import 'server-only'
import bcrypt from 'bcryptjs'
import { prisma } from '../db'
import { fail, num } from '../api'
import { roleName } from '../auth'
import { membershipOtpOn } from './sms'

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
const PHONE_RE = /^[0-9+\-\s()]{6,20}$/
const str = (v, max) => String(v ?? '').trim().slice(0, max)

// ---------- Business details ----------
export async function getBusiness() {
  const b = await prisma.businessSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } })
  return {
    name: b.name,
    tagline: b.tagline,
    gstin: b.gstin,
    phone: b.phone,
    receiptFooter: b.receiptFooter,
    // otp: paying with a card needs an OTP sent to the card holder (on when an SMS provider is set in .env)
    membership: { price: num(b.membershipPrice), value: num(b.membershipValue), months: b.membershipMonths, otp: membershipOtpOn() },
  }
}

export async function updateBusiness(body) {
  const data = {
    name: str(body.name, 60),
    tagline: str(body.tagline, 60),
    gstin: str(body.gstin, 15).toUpperCase(),
    phone: str(body.phone, 20),
    receiptFooter: str(body.receiptFooter, 300),
  }
  if (body.membership) {
    const m = body.membership
    const price = Math.round(Number(m.price) * 100) / 100
    const value = Math.round(Number(m.value) * 100) / 100
    const months = Number(m.months) || 0
    delete m.otp
    if (!(price > 0) || price > 1000000) fail(400, 'Membership price is not valid')
    if (!(value >= price) || value > 1000000) fail(400, 'Membership card value must be at least the price')
    if (!Number.isInteger(months) || months < 0 || months > 120) fail(400, 'Membership validity: 0 to 120 months')
    Object.assign(data, { membershipPrice: price, membershipValue: value, membershipMonths: months })
  }
  if (!data.name) fail(400, 'Business name is required')
  if (data.gstin && !GSTIN_RE.test(data.gstin)) fail(400, 'GSTIN format is not valid')
  if (data.phone && !PHONE_RE.test(data.phone)) fail(400, 'Phone number is not valid')
  await prisma.businessSettings.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } })
  return getBusiness()
}

// ---------- Stores ----------
export async function updateStore(id, body) {
  const store = await prisma.store.findUnique({ where: { id } })
  if (!store) fail(404, 'Store not found')
  const data = { name: str(body.name, 60), address: str(body.address, 200), phone: str(body.phone, 20) }
  if (!data.name) fail(400, 'Store name is required')
  if (data.phone && !PHONE_RE.test(data.phone)) fail(400, 'Phone number is not valid')
  if (await prisma.store.findFirst({ where: { name: data.name, NOT: { id } } })) fail(409, 'Another store has this name')
  return prisma.store.update({ where: { id }, data, select: { id: true, code: true, name: true, address: true, phone: true } })
}

// ---------- Stylists (Staff page) ----------
// Every stylist that has not been deleted
export const listStaff = () =>
  prisma.staff.findMany({
    where: { removedAt: null },
    orderBy: [{ active: 'desc' }, { name: 'asc' }],
    select: { id: true, name: true, storeId: true, active: true, createdAt: true },
  })

export async function saveStaff(id, body) {
  const name = str(body.name, 60)
  if (!name) fail(400, 'Stylist name is required')
  const storeId = body.storeId || null
  if (storeId && !(await prisma.store.findUnique({ where: { id: storeId } }))) fail(400, 'Store not found')
  const same = await prisma.staff.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, removedAt: null, ...(id ? { NOT: { id } } : {}) } })
  if (same) fail(409, `A stylist named ${same.name} is already there`)
  const data = { name, storeId, active: body.active !== false }
  if (id) {
    const s = await prisma.staff.findUnique({ where: { id } })
    if (!s || s.removedAt) fail(404, 'Stylist not found')
    return prisma.staff.update({ where: { id }, data })
  }
  return prisma.staff.create({ data })
}

// Delete a stylist. One who is on old bills is only marked as deleted, so those bills still show the name.
export async function deleteStaff(id) {
  const s = await prisma.staff.findUnique({ where: { id }, include: { _count: { select: { billLines: true } } } })
  if (!s || s.removedAt) fail(404, 'Stylist not found')
  if (s._count.billLines) await prisma.staff.update({ where: { id }, data: { active: false, removedAt: new Date() } })
  else await prisma.staff.delete({ where: { id } })
  return { ok: true }
}

// ---------- Logins (Access page) ----------
const userDto = (u) => ({
  id: u.id,
  name: u.name,
  username: u.username,
  role: roleName(u.role),
  storeId: u.storeId,
  active: u.active,
})

// Every login with when it was made, last sign-in, devices signed in right now and bills made
export async function listUsers() {
  const now = new Date()
  const users = await prisma.user.findMany({
    orderBy: [{ active: 'desc' }, { role: 'asc' }, { name: 'asc' }],
    include: {
      store: { select: { name: true } },
      _count: { select: { bills: true, sessions: { where: { expiresAt: { gt: now } } } } },
    },
  })
  return users.map((u) => ({
    ...userDto(u),
    storeName: u.store?.name || null,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
    signedIn: u._count.sessions,
    bills: u._count.bills,
  }))
}

// Sign a person out on every device (they must log in again)
export async function signOutUser(me, id) {
  if (id === me.id) fail(400, 'Use the log out button to sign yourself out')
  if (!(await prisma.user.findUnique({ where: { id } }))) fail(404, 'User not found')
  const { count } = await prisma.session.deleteMany({ where: { userId: id } })
  return { signedOut: count }
}

// Remove a login for good. Logins with bills or other records are kept for the history: disable them instead.
export async function deleteUser(me, id) {
  if (id === me.id) fail(400, 'You cannot delete your own login')
  const u = await prisma.user.findUnique({
    where: { id },
    include: { _count: { select: { bills: true, creditNotes: true, heldBills: true, drawerLogs: true } } },
  })
  if (!u) fail(404, 'User not found')
  if (u.role === 'ADMIN' && u.active && (await prisma.user.count({ where: { role: 'ADMIN', active: true } })) <= 1) {
    fail(400, 'At least one active admin is needed')
  }
  const c = u._count
  if (c.bills || c.creditNotes || c.heldBills || c.drawerLogs) {
    fail(409, `${u.name} has bills or other records, so the login cannot be deleted. Turn off "Can sign in" instead.`)
  }
  await prisma.user.delete({ where: { id } }) // sessions are removed with it
  return { ok: true }
}

function checkPassword(pw) {
  if (pw.length < 6) fail(400, 'Password must be at least 6 characters')
  if (pw.length > 72) fail(400, 'Password is too long')
}

export async function saveUser(me, id, body) {
  const role = body.role === 'admin' ? 'ADMIN' : body.role === 'manager' ? 'MANAGER' : 'EMPLOYEE'
  const name = str(body.name, 60)
  const username = str(body.username, 30).toLowerCase()
  // Employees work at one store; a manager may be given one store or all; admins have all
  const storeId = role === 'ADMIN' ? null : body.storeId || null
  const active = body.active !== false
  const password = body.password ? String(body.password) : ''

  if (!name) fail(400, 'Name is required')
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) fail(400, 'Username: 3-30 letters, numbers, dot, dash or underscore')
  if (role === 'EMPLOYEE' && !storeId) fail(400, 'Choose the store this employee works at')
  if (storeId && !(await prisma.store.findUnique({ where: { id: storeId } }))) fail(400, 'Store not found')
  if (await prisma.user.findFirst({ where: { username, ...(id ? { NOT: { id } } : {}) } })) fail(409, 'This username is already taken')
  if (!id || password) checkPassword(password)

  if (id) {
    const existing = await prisma.user.findUnique({ where: { id } })
    if (!existing) fail(404, 'User not found')
    // Never lock everyone out: keep at least one active admin
    const losingAdmin = existing.role === 'ADMIN' && existing.active && (role !== 'ADMIN' || !active)
    if (losingAdmin && (await prisma.user.count({ where: { role: 'ADMIN', active: true } })) <= 1) fail(400, 'At least one active admin is needed')
    if (id === me.id && (!active || role !== 'ADMIN')) fail(400, 'You cannot disable or demote your own login')
    const u = await prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: { name, username, role, storeId, active, ...(password ? { passwordHash: await bcrypt.hash(password, 10) } : {}) },
      })
      // Disabled or password reset: sign the person out everywhere
      if (!active || password) await tx.session.deleteMany({ where: { userId: id } })
      return updated
    })
    return userDto(u)
  }
  const u = await prisma.user.create({ data: { name, username, role, storeId, active, passwordHash: await bcrypt.hash(password, 10) } })
  return userDto(u)
}

export async function changeOwnPassword(me, body) {
  const user = await prisma.user.findUnique({ where: { id: me.id } })
  if (!(await bcrypt.compare(String(body.current || ''), user.passwordHash))) fail(400, 'Current password is wrong')
  const next = String(body.next || '')
  checkPassword(next)
  await prisma.user.update({ where: { id: me.id }, data: { passwordHash: await bcrypt.hash(next, 10) } })
  return { ok: true }
}
