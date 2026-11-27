import { readJson, route } from '@/lib/api'
import { createItem, listItems } from '@/lib/server/items'

export const GET = route(async () => ({ items: await listItems() }), { admin: true })

export const POST = route(async ({ request }) => ({ item: await createItem(await readJson(request)) }), { admin: true })
