import 'server-only'
import crypto from 'node:crypto'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { prisma } from './db'

export const SESSION_COOKIE = 'stylo3_session'
const SESSION_HOURS = 12

// Database role -> 'admin' | 'manager' | 'employee'
export const roleName = (r) => (r === 'ADMIN' ? 'admin' : r === 'MANAGER' ? 'manager' : 'employee')

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex')

// Starts a session: a random token goes in an httpOnly cookie, only its hash is stored
export async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3600 * 1000)
  await prisma.session.create({ data: { tokenHash: sha256(token), userId, expiresAt } })
  const store = await cookies()
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    // HTTPS only in production. ALLOW_HTTP=true lets it run on http://IP:port until the site has a domain.
    secure: process.env.NODE_ENV === 'production' && process.env.ALLOW_HTTP !== 'true',
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  })
}

export async function deleteSession() {
  const store = await cookies()
  const token = store.get(SESSION_COOKIE)?.value
  if (token) await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } })
  store.delete(SESSION_COOKIE)
}

// The signed-in user for this request, or null. Cached per request.
export const getCurrentUser = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  if (!token) return null
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { include: { store: true } } },
  })
  if (!session || session.expiresAt < new Date() || !session.user.active) return null
  const u = session.user
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    role: roleName(u.role),
    storeId: u.storeId,
    storeName: u.store?.name || null,
  }
})

export const isAdmin = (user) => user?.role === 'admin'
