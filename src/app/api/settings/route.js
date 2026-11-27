import { readJson, route } from '@/lib/api'
import { getBusiness, updateBusiness } from '@/lib/server/settings'

export const GET = route(async () => ({ business: await getBusiness() }))

export const PATCH = route(async ({ request }) => ({ business: await updateBusiness(await readJson(request)) }), { admin: true })
