import { readJson, route } from '@/lib/api'
import { listStaff, saveStaff } from '@/lib/server/settings'

export const GET = route(async () => ({ staff: await listStaff() }), { admin: true })

export const POST = route(async ({ request }) => ({ staff: await saveStaff(null, await readJson(request)) }), { admin: true })
