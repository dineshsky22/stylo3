import { readJson, route } from '@/lib/api'
import { deleteUser, saveUser } from '@/lib/server/settings'

export const PATCH = route(async ({ request, params, user }) => ({ user: await saveUser(user, params.id, await readJson(request)) }), { admin: true })

export const DELETE = route(async ({ params, user }) => deleteUser(user, params.id), { admin: true })
