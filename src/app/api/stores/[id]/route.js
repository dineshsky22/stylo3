import { readJson, route } from '@/lib/api'
import { updateStore } from '@/lib/server/settings'

export const PATCH = route(async ({ request, params }) => ({ store: await updateStore(params.id, await readJson(request)) }), { admin: true })
