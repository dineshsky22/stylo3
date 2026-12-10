import { readJson, resolveStoreId, route } from '@/lib/api'
import { listMemberships, sellMembership } from '@/lib/server/memberships'

// Membership cards: ?q=card number, mobile or name | ?customerId=
export const GET = route(async ({ request }) => {
  const q = new URL(request.url).searchParams
  return { cards: await listMemberships({ q: q.get('q'), customerId: q.get('customerId') }) }
})

// Sell a new card: { storeId, customerId, payments: [{ mode, amount, ref }] }
export const POST = route(async ({ request, user }) => {
  const body = await readJson(request)
  return { card: await sellMembership(user, resolveStoreId(user, body.storeId), body) }
})
