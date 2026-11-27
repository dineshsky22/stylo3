import 'server-only'
import { NextResponse } from 'next/server'
import { unstable_rethrow } from 'next/navigation'
import { getCurrentUser } from './auth'

export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export const fail = (status, message) => {
  throw new ApiError(status, message)
}

// Wraps a route handler: checks login (and admin role when asked), turns errors into JSON
export function route(fn, { admin = false, public: isPublic = false } = {}) {
  return async (request, context) => {
    try {
      const user = isPublic ? null : await getCurrentUser()
      if (!isPublic && !user) fail(401, 'Please sign in again')
      if (admin && user.role !== 'admin') fail(403, 'Only the admin can do this')
      const params = context?.params ? await context.params : {}
      const result = await fn({ request, user, params })
      return result instanceof Response ? result : NextResponse.json(result ?? { ok: true })
    } catch (e) {
      // Let Next.js handle its own internal signals (e.g. during build)
      unstable_rethrow(e)
      if (e instanceof ApiError) return NextResponse.json({ error: e.message }, { status: e.status })
      console.error(e)
      return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
    }
  }
}

export async function readJson(request) {
  try {
    return await request.json()
  } catch {
    fail(400, 'Invalid request')
  }
}

// Prisma Decimal -> number
export const num = (d) => (d === null || d === undefined ? null : Number(d))

// Employees can only work in their own store; admins pick any store
export function resolveStoreId(user, requested) {
  if (user.role !== 'admin') return user.storeId
  if (!requested) fail(400, 'Store is required')
  return requested
}
