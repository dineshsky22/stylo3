// Shared by the billing screen, the payment window and the membership window

// Card numbers look like MTVM-00001
export const CARD_RE = /^M[A-Z0-9]+-\d{5,}$/i

// Card number from a scan: either the number itself or the link in the QR code (…/m/MTVM-00001)
export function cardFromScan(code) {
  const text = String(code || '').trim()
  const fromLink = text.match(/\/m\/([A-Za-z0-9-]+)\/?$/)
  const no = fromLink ? decodeURIComponent(fromLink[1]) : text
  return CARD_RE.test(no) ? no.toUpperCase() : null
}

// Card value from the price and the extra percentage: ₹5,000 + 30% = ₹6,500
export const cardValue = (price, pct) => Math.round(Number(price) * (1 + Number(pct) / 100) * 100) / 100

// Extra percentage a plan gives: ₹5,000 → ₹6,500 is 30%
export const extraPct = (price, value) => (Number(price) > 0 ? Math.round((Number(value) / Number(price) - 1) * 10000) / 100 : 0)

// Today in India as YYYY-MM-DD, moved on by `months`
export function isoDay(months = 0) {
  const [y, m, d] = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1 + months, d))
  // 31 Jan + 1 month gives the last day of February, not 3 March
  if (t.getUTCDate() !== d) t.setUTCDate(0)
  return t.toISOString().slice(0, 10)
}
