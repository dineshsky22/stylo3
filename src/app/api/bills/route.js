import { readJson, resolveStoreId, route } from '@/lib/api'
import { createBill, recentBills } from '@/lib/server/bills'

// Recent bills of a store (used by Returns)
export const GET = route(async ({ request, user }) => {
  const storeId = resolveStoreId(user, new URL(request.url).searchParams.get('storeId'))
  return { bills: await recentBills(storeId) }
})

export const POST = route(async ({ request, user }) => {
  const body = await readJson(request)
  const storeId = resolveStoreId(user, body.storeId)
  return { bill: await createBill(user, storeId, body) }
})
