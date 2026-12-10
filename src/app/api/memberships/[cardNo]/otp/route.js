import { readJson, route } from '@/lib/api'
import { sendMembershipOtp } from '@/lib/server/memberships'

// Send an OTP to the card holder before the card pays a bill: { amount }
export const POST = route(async ({ request, params }) => {
  const body = await readJson(request)
  return sendMembershipOtp(decodeURIComponent(params.cardNo), body.amount)
})
