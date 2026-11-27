// Paytm EDC (card machine) integration - "POS connection via Payment Request".
// Billing sends the amount to Paytm's cloud, the request appears on the shop's Paytm machine,
// the customer taps/swipes/scans there, and billing polls the status until it is final.
//
// The Paytm merchant key must never be in the browser, so live mode calls our own backend,
// which signs the request (JWT) and forwards it to Paytm. Expected backend contract:
//   POST {apiBase}/sale    { mid, tid, orderId, amount, mode }  -> { requestId }
//   GET  {apiBase}/status?requestId=&mid=                        -> { status, approvalCode, rrn, cardLast4, payMode, message }
//   POST {apiBase}/cancel  { mid, tid, requestId }               -> { ok }
// status is one of Paytm's values: IN_QUEUE, PENDING, COMPLETED, FAILED, EXPIRED, CANCELLED.

export const FINAL_STATES = ['COMPLETED', 'FAILED', 'EXPIRED', 'CANCELLED']

export const STATUS_TEXT = {
  SENDING: 'Sending to Paytm machine…',
  IN_QUEUE: 'Sent. Waiting for the machine to pick it up…',
  PENDING: 'Customer is paying on the Paytm machine…',
  COMPLETED: 'Payment approved',
  FAILED: 'Payment declined',
  EXPIRED: 'Request expired - no payment was taken',
  CANCELLED: 'Request cancelled',
}

// ---------- Live (through our backend) ----------
async function call(url, options) {
  const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...options })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.message || `Paytm server error (${res.status})`)
  return body
}

const liveApi = (cfg) => ({
  sale: ({ orderId, amount, mode }) =>
    call(`${cfg.apiBase}/sale`, { method: 'POST', body: JSON.stringify({ mid: cfg.mid, tid: cfg.tid, orderId, amount, mode }) }),
  status: (requestId) =>
    call(`${cfg.apiBase}/status?requestId=${encodeURIComponent(requestId)}&mid=${encodeURIComponent(cfg.mid)}`),
  cancel: (requestId) =>
    call(`${cfg.apiBase}/cancel`, { method: 'POST', body: JSON.stringify({ mid: cfg.mid, tid: cfg.tid, requestId }) }),
})

export const paytmApi = (cfg) => liveApi(cfg)

// Live link to the Paytm machine is on hold at the client's request. Set to true to turn it back on.
export const PAYTM_LINK_ENABLED = false

export const paytmReady = (cfg) => PAYTM_LINK_ENABLED && cfg.provider === 'paytm' && !!(cfg.mid && cfg.tid && cfg.apiBase)
