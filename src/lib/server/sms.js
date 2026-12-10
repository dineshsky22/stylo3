import 'server-only'
import { fail } from '../api'

// Sends the membership OTP by SMS. The provider is chosen with SMS_PROVIDER in .env:
//   fast2sms  FAST2SMS_API_KEY                      (OTP route: "Your OTP is 123456")
//   msg91     MSG91_AUTH_KEY, MSG91_OTP_TEMPLATE_ID (DLT approved template with ##OTP##)
//   console   no SMS: the code is written to the server log and, outside production, shown on screen (for testing)
//   (empty)   OTP is switched off: a membership card pays without an OTP
// Returns { shown: code } only in console test mode.
export const smsMode = () => (process.env.SMS_PROVIDER || '').trim().toLowerCase()

// Paying with a membership card needs an OTP only when an SMS provider is set
export const membershipOtpOn = () => !!smsMode()

export async function sendOtpSms(phone, code) {
  const mode = smsMode()
  if (!mode) fail(400, 'OTP is switched off. The card can pay without it.')
  if (mode === 'console') {
    console.log(`[membership OTP] ${phone}: ${code}`)
    return process.env.NODE_ENV === 'production' ? {} : { shown: code }
  }

  let res
  try {
    if (mode === 'fast2sms') {
      const key = process.env.FAST2SMS_API_KEY
      if (!key) fail(503, 'OTP SMS is not set up (FAST2SMS_API_KEY missing)')
      res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: { authorization: key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ route: 'otp', variables_values: code, numbers: phone }),
        signal: AbortSignal.timeout(10000),
      })
    } else if (mode === 'msg91') {
      const key = process.env.MSG91_AUTH_KEY
      const template = process.env.MSG91_OTP_TEMPLATE_ID
      if (!key || !template) fail(503, 'OTP SMS is not set up (MSG91_AUTH_KEY / MSG91_OTP_TEMPLATE_ID missing)')
      const q = new URLSearchParams({ template_id: template, mobile: `91${phone}`, otp: code })
      res = await fetch(`https://control.msg91.com/api/v5/otp?${q}`, {
        method: 'POST',
        headers: { authkey: key, 'Content-Type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(10000),
      })
    } else {
      fail(503, `Unknown SMS_PROVIDER "${mode}"`)
    }
  } catch (e) {
    if (e?.status) throw e
    console.error('OTP SMS failed', e)
    fail(502, 'Could not send the OTP SMS. Check the internet and try again.')
  }
  const body = await res.json().catch(() => ({}))
  // Fast2SMS answers { return: true }, MSG91 { type: 'success' }
  const ok = res.ok && body.return !== false && body.type !== 'error'
  if (!ok) {
    console.error('OTP SMS refused', res.status, body)
    fail(502, 'The SMS service did not send the OTP. Try again, or check the SMS settings.')
  }
  return {}
}
