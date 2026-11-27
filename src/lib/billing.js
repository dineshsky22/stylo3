export const inr = (n) => {
  const v = Number(n) || 0
  const abs = Math.abs(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return (v < 0 ? '−₹' : '₹') + abs
}

export const r2 = (n) => Math.round(n * 100) / 100

const rupees = (n) => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })

// "₹999 – ₹1,999" for items whose price is a range, otherwise null
export const priceLabel = (item) => (item.priceMax ? `${rupees(item.price)} – ${rupees(item.priceMax)}` : null)

// Prices are GST inclusive. Line discount % is applied first, then the bill discount is spread proportionally.
export function calcBill(lines, billDiscount) {
  const rows = lines.map((l) => {
    const gross = l.price * l.qty
    const lineDisc = (gross * (l.discount || 0)) / 100
    return { ...l, gross, lineDisc, net: gross - lineDisc }
  })

  const gross = rows.reduce((s, r) => s + r.gross, 0)
  const mrpTotal = rows.reduce((s, r) => s + (r.mrp || r.price) * r.qty, 0)
  const lineDiscTotal = rows.reduce((s, r) => s + r.lineDisc, 0)
  const afterLine = gross - lineDiscTotal

  let billDisc =
    billDiscount.type === 'percent'
      ? (afterLine * (Number(billDiscount.value) || 0)) / 100
      : Number(billDiscount.value) || 0
  billDisc = Math.min(Math.max(billDisc, 0), afterLine)

  const factor = afterLine > 0 ? (afterLine - billDisc) / afterLine : 0

  const byRate = {}
  const finalRows = rows.map((r) => {
    const final = r.net * factor
    const taxable = final / (1 + r.gst / 100)
    const slab = (byRate[r.gst] ||= { rate: r.gst, taxable: 0, tax: 0 })
    slab.taxable += taxable
    slab.tax += final - taxable
    return { ...r, final: r2(final), taxable: r2(taxable) }
  })

  const gstSummary = Object.values(byRate)
    .sort((a, b) => a.rate - b.rate)
    .map((s) => ({ rate: s.rate, taxable: r2(s.taxable), cgst: r2(s.tax / 2), sgst: r2(s.tax / 2) }))

  const taxable = gstSummary.reduce((s, g) => s + g.taxable, 0)
  const cgst = gstSummary.reduce((s, g) => s + g.cgst, 0)
  const sgst = gstSummary.reduce((s, g) => s + g.sgst, 0)

  const total = afterLine - billDisc
  const rounded = Math.round(total)

  return {
    rows: finalRows,
    gross: r2(gross),
    discount: r2(lineDiscTotal + billDisc),
    savings: r2(mrpTotal - total),
    gstSummary,
    taxable: r2(taxable),
    cgst: r2(cgst),
    sgst: r2(sgst),
    total: r2(total),
    roundOff: r2(rounded - total),
    grandTotal: rounded,
    itemCount: lines.reduce((s, l) => s + l.qty, 0),
  }
}

export const storeCode = (store) => store.slice(0, 3).toUpperCase()

export const docNumber = (prefix, store, count) => `${prefix}${storeCode(store)}-${String(count + 1).padStart(5, '0')}`
