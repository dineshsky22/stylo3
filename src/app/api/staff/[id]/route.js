import { readJson, route } from '@/lib/api'
import { deleteStaff, saveStaff } from '@/lib/server/settings'

export const PATCH = route(async ({ request, params }) => ({ staff: await saveStaff(params.id, await readJson(request)) }), { admin: true })

export const DELETE = route(async ({ params }) => deleteStaff(params.id), { admin: true })
