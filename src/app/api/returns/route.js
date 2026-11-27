import { readJson, resolveStoreId, route } from '@/lib/api'
import { createReturn } from '@/lib/server/bills'

export const POST = route(async ({ request, user }) => {
  const body = await readJson(request)
  const storeId = resolveStoreId(user, body.storeId)
  return await createReturn(user, storeId, body)
})
