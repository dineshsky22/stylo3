import { readJson, route } from '@/lib/api'
import { listUsers, saveUser } from '@/lib/server/settings'

export const GET = route(async () => ({ users: await listUsers() }), { admin: true })

export const POST = route(async ({ request, user }) => ({ user: await saveUser(user, null, await readJson(request)) }), { admin: true })
