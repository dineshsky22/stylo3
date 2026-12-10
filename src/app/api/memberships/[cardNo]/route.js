import { fail, route } from '@/lib/api'
import { getMembership } from '@/lib/server/memberships'

// One card with its balance and every bill it paid
export const GET = route(async ({ params }) => {
  const card = await getMembership(decodeURIComponent(params.cardNo))
  if (!card) fail(404, 'Card not found')
  return { card }
})
