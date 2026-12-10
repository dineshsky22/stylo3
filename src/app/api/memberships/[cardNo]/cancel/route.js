import { readJson, route } from '@/lib/api'
import { cancelMembership } from '@/lib/server/memberships'

// Admin: cancel an unused card sold by mistake: { reason }
export const POST = route(
  async ({ request, user, params }) => {
    const body = await readJson(request)
    return { card: await cancelMembership(user, decodeURIComponent(params.cardNo), body.reason) }
  },
  { admin: true },
)
