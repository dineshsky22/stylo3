import { readJson, route } from '@/lib/api'
import { verifyMembershipOtp } from '@/lib/server/memberships'

// Check the OTP the customer reads out: { otpId, code }
export const POST = route(async ({ request, params }) => {
  const body = await readJson(request)
  return verifyMembershipOtp(decodeURIComponent(params.cardNo), body.otpId, body.code)
})
