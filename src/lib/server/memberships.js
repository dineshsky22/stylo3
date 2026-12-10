import 'server-only'
import crypto from 'node:crypto'
import { prisma } from '../db'
import { fail, num } from '../api'
import { r2 } from '../billing'
import { cardValue, isoDay } from '../membership'
import { docNo, nextNumber } from './counters'
import { membershipOtpOn, sendOtpSms } from './sms'

// Membership cards: the customer pays the plan price once (e.g. ₹5,000) and can spend up to the card value
// (e.g. ₹6,500) on bills. When an SMS provider is set, spending needs an OTP sent to the card holder's mobile.

const SALE_MODES = ['cash', 'card', 'upi']
const OTP_MINUTES = 10 // an OTP must be typed within this time
const VERIFIED_MINUTES = 30 // and the bill saved within this time after it was checked
const OTP_TRIES = 5
const OTP_GAP_SECONDS = 30
const OTP_PER_HOUR = 6

export const normCardNo = (v) => String(v || '').trim().toUpperCase()
const hashOtp = (otpId, code) => crypto.createHash('sha256').update(`${otpId}:${code}`).digest('hex')
const maskPhone = (p) => (p ? `${'X'.repeat(Math.max(0, p.length - 4))}${p.slice(-4)}` : '')

const INCLUDE = {
  customer: { select: { id: true, name: true, phone: true, gender: true } },
  store: { select: { name: true } },
  soldBy: { select: { name: true } },
}

function cardStatus(m, now = new Date()) {
  if (m.cancelledAt) return 'cancelled'
  if (m.validUntil && m.validUntil < now) return 'expired'
  if (num(m.value) - num(m.used) <= 0) return 'used'
  return 'active'
}

export function membershipDto(m) {
  const value = num(m.value)
  const used = num(m.used)
  return {
    id: m.id,
    cardNo: m.cardNo,
    customer: m.customer
      ? { id: m.customer.id, name: m.customer.name, phone: m.customer.phone, gender: m.customer.gender ? m.customer.gender.toLowerCase() : null }
      : null,
    store: m.store?.name || '',
    soldBy: m.soldBy?.name || '',
    price: num(m.price),
    value,
    used,
    balance: r2(value - used),
    usedPct: value ? Math.round((used / value) * 100) : 0,
    balancePct: value ? Math.round(((value - used) / value) * 100) : 0,
    validUntil: m.validUntil ? m.validUntil.toISOString() : null,
    createdAt: m.createdAt.toISOString(),
    status: cardStatus(m),
    payments: Array.isArray(m.payments) ? m.payments : [],
    change: num(m.change),
    cancelled: m.cancelledAt ? { at: m.cancelledAt.toISOString(), by: m.cancelledBy, reason: m.cancelReason } : null,
    ...(m.txns
      ? {
          txns: m.txns.map((t) => ({
            at: t.createdAt.toISOString(),
            kind: t.kind,
            amount: num(t.amount),
            balanceAfter: num(t.balanceAfter),
            billNo: t.bill?.billNo || null,
            by: t.by,
            note: t.note,
          })),
        }
      : {}),
  }
}

// Cards by card number, or every card of a mobile number / customer. Newest first.
export async function listMemberships({ q, customerId }) {
  const text = normCardNo(q)
  let where = {}
  if (customerId) where = { customerId: String(customerId) }
  else if (/^\d{10}$/.test(text)) where = { customer: { phone: text } }
  else if (text) where = { OR: [{ cardNo: { contains: text } }, { customer: { name: { contains: String(q).trim(), mode: 'insensitive' } } }] }
  const list = await prisma.membership.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100, include: INCLUDE })
  return list.map(membershipDto)
}

export async function getMembership(cardNo) {
  const m = await prisma.membership.findUnique({
    where: { cardNo: normCardNo(cardNo) },
    include: { ...INCLUDE, txns: { orderBy: { createdAt: 'desc' }, include: { bill: { select: { billNo: true } } } } },
  })
  return m && membershipDto(m)
}

// Sell a new card to a customer. The plan in Settings is the default; an admin or manager can change the price
// and the extra % for this card. The end date is chosen when selling (the card stops working after that day).
export async function sellMembership(user, storeId, body) {
  const business = await prisma.businessSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } })
  let price = num(business.membershipPrice)
  let value = num(business.membershipValue)
  if (user.role === 'admin' || user.role === 'manager') {
    if (body.price != null && body.price !== '') price = r2(Number(body.price))
    if (body.value != null && body.value !== '') value = r2(Number(body.value))
    else if (body.extraPct != null && body.extraPct !== '') {
      const pct = Number(body.extraPct)
      if (!Number.isFinite(pct) || pct < 0 || pct > 200) fail(400, 'Extra % must be between 0 and 200')
      value = cardValue(price, pct)
    }
    if (!(price > 0) || price > 1000000) fail(400, 'Card price is not valid')
    if (!(value >= price)) fail(400, 'Card value must be at least what the customer pays')
    if (value > price * 3) fail(400, 'Extra can be at most 200%')
  }

  // Valid till the end of the chosen day, Indian time
  const day = String(body.validUntil || '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) fail(400, 'Choose the expiry date of the card')
  const validUntil = new Date(`${day}T23:59:59.999+05:30`)
  if (Number.isNaN(validUntil.getTime()) || day !== new Date(validUntil.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)) {
    fail(400, 'Expiry date is not valid')
  }
  if (day < isoDay(0)) fail(400, 'Expiry date cannot be in the past')
  if (day > isoDay(120)) fail(400, 'Expiry date can be at most 10 years from today')

  const payments = (Array.isArray(body.payments) ? body.payments : [])
    .map((p) => ({ mode: p.mode, amount: r2(Number(p.amount)), ref: String(p.ref || '').trim().slice(0, 40), ...(p.edc ? { edc: p.edc } : {}) }))
    .filter((p) => p.amount > 0)
  if (!payments.length) fail(400, 'Add a payment')
  if (payments.some((p) => !SALE_MODES.includes(p.mode) || !Number.isFinite(p.amount))) fail(400, 'A membership card can be paid by cash, card or UPI')
  const paid = r2(payments.reduce((s, p) => s + p.amount, 0))
  const cash = r2(payments.filter((p) => p.mode === 'cash').reduce((s, p) => s + p.amount, 0))
  if (paid < price) fail(400, `Payment is short by ₹${r2(price - paid)}`)
  const change = r2(paid - price)
  if (change > cash) fail(400, 'Card/UPI amount cannot be more than the card price')

  const m = await prisma.$transaction(async (tx) => {
    const customer = body.customerId ? await tx.customer.findUnique({ where: { id: String(body.customerId) } }) : null
    if (!customer) fail(400, 'Choose the customer for this card')
    const store = await tx.store.findUnique({ where: { id: storeId } })
    if (!store || !store.active) fail(400, 'Store not found')
    const n = await nextNumber(tx, storeId, 'MEM')
    return tx.membership.create({
      data: {
        cardNo: docNo('M', store.code, n),
        customerId: customer.id,
        storeId,
        soldById: user.id,
        price,
        value,
        validUntil,
        payments,
        change,
      },
      include: { ...INCLUDE, txns: { include: { bill: { select: { billNo: true } } } } },
    })
  })
  return membershipDto(m)
}

// Admin: cancel a card that was sold by mistake. Only a card that has not been used.
export async function cancelMembership(user, cardNo, reason) {
  const why = String(reason || '').trim().slice(0, 200)
  if (!why) fail(400, 'Enter the reason for cancelling')
  const res = await prisma.membership.updateMany({
    where: { cardNo: normCardNo(cardNo), cancelledAt: null, used: 0 },
    data: { cancelledAt: new Date(), cancelledBy: user.name, cancelReason: why },
  })
  if (res.count === 0) {
    const m = await prisma.membership.findUnique({ where: { cardNo: normCardNo(cardNo) } })
    if (!m) fail(404, 'Card not found')
    if (m.cancelledAt) fail(400, 'This card is already cancelled')
    fail(400, 'This card has been used on bills, so it cannot be cancelled')
  }
  return getMembership(cardNo)
}

function checkUsable(m) {
  const status = cardStatus(m)
  if (status === 'cancelled') fail(400, `Card ${m.cardNo} was cancelled`)
  if (status === 'expired') fail(400, `Card ${m.cardNo} expired on ${m.validUntil.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}`)
  if (status === 'used') fail(400, `Card ${m.cardNo} has no balance left`)
}

// Sends an OTP to the card holder for paying `amount` with the card
export async function sendMembershipOtp(cardNo, amount) {
  const want = r2(Number(amount))
  if (!(want > 0)) fail(400, 'Enter the amount to pay with the card')
  const m = await prisma.membership.findUnique({ where: { cardNo: normCardNo(cardNo) }, include: { customer: true } })
  if (!m) fail(404, 'Card not found')
  checkUsable(m)
  const balance = r2(num(m.value) - num(m.used))
  if (want > balance) fail(400, `Card balance is only ₹${balance}`)
  if (!/^\d{10}$/.test(m.customer.phone)) fail(400, 'The card holder has no valid mobile number')

  const now = Date.now()
  const recent = await prisma.membershipOtp.findMany({
    where: { membershipId: m.id, createdAt: { gt: new Date(now - 3600 * 1000) } },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  })
  if (recent[0] && now - recent[0].createdAt.getTime() < OTP_GAP_SECONDS * 1000) fail(429, `Wait ${OTP_GAP_SECONDS} seconds before sending another OTP`)
  if (recent.length >= OTP_PER_HOUR) fail(429, 'Too many OTPs for this card. Try again after some time.')

  const code = String(crypto.randomInt(100000, 1000000))
  const id = crypto.randomBytes(16).toString('hex')
  const otp = await prisma.membershipOtp.create({
    data: { id, membershipId: m.id, codeHash: hashOtp(id, code), amount: want, expiresAt: new Date(now + OTP_MINUTES * 60 * 1000) },
  })
  try {
    const sent = await sendOtpSms(m.customer.phone, code)
    return { otpId: otp.id, phone: maskPhone(m.customer.phone), minutes: OTP_MINUTES, ...(sent.shown ? { testCode: sent.shown } : {}) }
  } catch (e) {
    await prisma.membershipOtp.delete({ where: { id: otp.id } }).catch(() => {})
    throw e
  }
}

// Checks the code the customer reads out
export async function verifyMembershipOtp(cardNo, otpId, code) {
  const otp = await prisma.membershipOtp.findUnique({ where: { id: String(otpId || '') }, include: { membership: true } })
  if (!otp || otp.membership.cardNo !== normCardNo(cardNo)) fail(400, 'Send the OTP again')
  if (otp.usedAt) fail(400, 'This OTP was already used. Send a new one.')
  if (otp.verifiedAt) return { ok: true, amount: num(otp.amount) }
  if (otp.expiresAt < new Date()) fail(400, 'The OTP has expired. Send a new one.')
  if (otp.attempts >= OTP_TRIES) fail(400, 'Too many wrong tries. Send a new OTP.')
  const given = String(code || '').trim()
  const ok = /^\d{6}$/.test(given) && crypto.timingSafeEqual(Buffer.from(hashOtp(otp.id, given)), Buffer.from(otp.codeHash))
  if (!ok) {
    const res = await prisma.membershipOtp.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } })
    const left = OTP_TRIES - res.attempts
    fail(400, left > 0 ? `Wrong OTP. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong tries. Send a new OTP.')
  }
  await prisma.membershipOtp.update({ where: { id: otp.id }, data: { verifiedAt: new Date() } })
  return { ok: true, amount: num(otp.amount) }
}

// ---------- Used by bills (inside the bill's transaction) ----------

// Takes `amount` off the card. Needs a checked OTP when OTP is switched on, unless `free` covers it
// (an admin editing a bill that already used this card for at least that much).
// Returns what the bill's payment row and the card history need.
export async function spendMembership(tx, { cardNo, amount, otpId, free = 0 }) {
  const m = await tx.membership.findUnique({ where: { cardNo: normCardNo(cardNo) } })
  if (!m) fail(400, `Membership card ${cardNo} not found`)
  // No OTP when it is switched off (no SMS provider), or when an admin edits a bill this card already paid
  const waived = amount <= free || !membershipOtpOn()
  if (m.cancelledAt) fail(400, `Card ${m.cardNo} was cancelled`)
  if (amount > free) checkUsable(m)
  if (!waived) {
    const otp = otpId ? await tx.membershipOtp.findUnique({ where: { id: String(otpId) } }) : null
    if (!otp || otp.membershipId !== m.id || !otp.verifiedAt) fail(400, 'Verify the OTP sent to the card holder first')
    if (otp.usedAt) fail(400, 'This OTP was already used. Send a new one.')
    if (Date.now() - otp.verifiedAt.getTime() > VERIFIED_MINUTES * 60 * 1000) fail(400, 'The OTP is too old. Send a new one.')
    if (amount > num(otp.amount)) fail(400, `The OTP was sent for ₹${num(otp.amount)}. Send a new OTP for ₹${amount}.`)
    const used = await tx.membershipOtp.updateMany({ where: { id: otp.id, usedAt: null }, data: { usedAt: new Date() } })
    if (used.count === 0) fail(400, 'This OTP was already used. Send a new one.')
  }
  if (!(amount > 0)) fail(400, 'Invalid membership amount')
  // Only succeeds if the balance still covers it (another counter may have used the card meanwhile)
  const rows = await tx.$queryRaw`UPDATE "Membership" SET used = used + ${amount}::numeric
    WHERE id = ${m.id} AND used + ${amount}::numeric <= value RETURNING used, value`
  if (!rows.length) fail(400, `Card balance is only ₹${r2(num(m.value) - num(m.used))}`)
  return { membershipId: m.id, cardNo: m.cardNo, amount, balanceAfter: r2(num(rows[0].value) - num(rows[0].used)) }
}

export async function recordMembershipSpend(tx, billId, uses, by) {
  for (const u of uses) {
    await tx.membershipTxn.create({
      data: { membershipId: u.membershipId, billId, kind: 'spent', amount: u.amount, balanceAfter: u.balanceAfter, by },
    })
  }
}

// Puts card money paid on a bill back on the card (bill cancelled, or edited)
export async function giveBackMembership(tx, bill, by, note) {
  for (const p of bill.payments) {
    if (p.mode !== 'membership') continue
    const id = p.meta?.membershipId
    const m = id ? await tx.membership.findUnique({ where: { id } }) : await tx.membership.findUnique({ where: { cardNo: p.ref } })
    if (!m) continue
    const amount = num(p.amount)
    const updated = await tx.membership.update({ where: { id: m.id }, data: { used: { decrement: amount } } })
    await tx.membershipTxn.create({
      data: { membershipId: m.id, billId: bill.id, kind: 'returned', amount, balanceAfter: r2(num(updated.value) - num(updated.used)), by, note },
    })
  }
}

// Membership summary for the sales report
export async function membershipReport({ from, to, storeId }) {
  const where = { createdAt: { gte: from, lt: to }, cancelledAt: null, ...(storeId ? { storeId } : {}) }
  const [sold, active] = await Promise.all([
    prisma.membership.aggregate({ where, _count: true, _sum: { price: true, value: true } }),
    prisma.membership.aggregate({
      where: { cancelledAt: null, ...(storeId ? { storeId } : {}), OR: [{ validUntil: null }, { validUntil: { gt: new Date() } }] },
      _count: true,
      _sum: { value: true, used: true },
    }),
  ])
  return {
    sold: sold._count,
    received: num(sold._sum.price) || 0,
    cardValue: num(sold._sum.value) || 0,
    activeCards: active._count,
    balanceLeft: r2((num(active._sum.value) || 0) - (num(active._sum.used) || 0)),
  }
}
