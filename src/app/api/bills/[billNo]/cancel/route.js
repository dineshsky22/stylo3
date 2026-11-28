import { readJson, route } from '@/lib/api'
import { cancelBill } from '@/lib/server/bills'

// Admin: cancel a bill with a reason. Stock and wallet money go back; the bill no longer counts in sales.
export const POST = route(
  async ({ request, user, params }) => {
    const body = await readJson(request)
    return { bill: await cancelBill(user, decodeURIComponent(params.billNo), body.reason) }
  },
  { admin: true },
)
