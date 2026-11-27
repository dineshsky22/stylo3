import { readJson, route } from '@/lib/api'
import { updateItem } from '@/lib/server/items'

export const PATCH = route(async ({ request, params }) => ({ item: await updateItem(params.id, await readJson(request)) }), {
  admin: true,
})
