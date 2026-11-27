import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/db'
import { createSession } from '@/lib/auth'
import { fail, readJson, route } from '@/lib/api'

// Slow down password guessing: 5 wrong tries locks that username for 1 minute (per server process)
const attempts = new Map()
const MAX = 5
const LOCK_MS = 60 * 1000

export const POST = route(
  async ({ request }) => {
    const body = await readJson(request)
    const username = String(body.username || '').trim().toLowerCase()
    const password = String(body.password || '')
    if (!username || !password) fail(400, 'Enter your username and password')

    const a = attempts.get(username)
    if (a && a.lockedUntil > Date.now()) {
      fail(429, `Too many wrong attempts. Try again in ${Math.ceil((a.lockedUntil - Date.now()) / 1000)} seconds.`)
    }

    const user = await prisma.user.findUnique({ where: { username } })
    const ok = user && (await bcrypt.compare(password, user.passwordHash))
    if (!ok) {
      const count = (a?.count || 0) + 1
      attempts.set(username, count >= MAX ? { count: 0, lockedUntil: Date.now() + LOCK_MS } : { count, lockedUntil: 0 })
      fail(401, count >= MAX ? 'Too many wrong attempts. Login is locked for 1 minute.' : 'Wrong username or password')
    }
    if (!user.active) fail(403, 'This account is disabled. Please contact the admin.')

    attempts.delete(username)
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
    await createSession(user.id)
    return { ok: true, role: user.role === 'ADMIN' ? 'admin' : 'employee' }
  },
  { public: true },
)
