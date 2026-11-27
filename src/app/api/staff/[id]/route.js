import { readJson, route } from '@/lib/api'
import { saveStaff } from '@/lib/server/settings'

export const PATCH = route(async ({ request, params }) => ({ staff: await saveStaff(params.id, await readJson(request)) }), { admin: true })
