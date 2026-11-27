// ESC/POS command builder for 58mm / 80mm thermal receipt printers.
// Works with Epson TM series and most generic "POS-80" / "POS-58" printers.

import { PAYMENT_MODES } from '@/lib/constants'

const ESC = 0x1b
const GS = 0x1d

export const CMD = {
  init: [ESC, 0x40],
  alignLeft: [ESC, 0x61, 0],
  alignCenter: [ESC, 0x61, 1],
  boldOn: [ESC, 0x45, 1],
  boldOff: [ESC, 0x45, 0],
  sizeNormal: [GS, 0x21, 0x00],
  sizeDouble: [GS, 0x21, 0x11],
  sizeTall: [GS, 0x21, 0x01],
  feed: (n) => [ESC, 0x64, n],
  cut: [GS, 0x56, 66, 0], // feed to cutter and partial cut
}

// Cash drawer kick through the printer's RJ11 port. pin 2 => m=0, pin 5 => m=1
export const drawerKick = (pin = 2) => [ESC, 0x70, pin === 5 ? 1 : 0, 0x19, 0xfa]

export const paperColumns = (width) => (width === 58 ? 32 : 48)

// Printers use a single-byte code page, so keep text to plain ASCII
const ascii = (s) =>
  String(s ?? '')
    .replace(/₹/g, 'Rs.')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[·•]/g, '-')
    .replace(/[–—−]/g, '-')
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]/g, '')

const num = (n) => (Number(n) || 0).toFixed(2)

class Builder {
  constructor(cols) {
    this.cols = cols
    this.bytes = []
  }
  raw(arr) {
    this.bytes.push(...arr)
    return this
  }
  text(s) {
    for (const ch of ascii(s)) this.bytes.push(ch.charCodeAt(0))
    return this
  }
  line(s = '') {
    return this.text(s).raw([0x0a])
  }
  rule(ch = '-') {
    return this.line(ch.repeat(this.cols))
  }
  // Long text wrapped onto as many lines as needed
  wrap(s) {
    const words = ascii(s).split(' ')
    let cur = ''
    for (const w of words) {
      if ((cur + ' ' + w).trim().length > this.cols) {
        this.line(cur)
        cur = w.slice(0, this.cols)
      } else cur = (cur + ' ' + w).trim()
    }
    if (cur) this.line(cur)
    return this
  }
  // Left label + right value on one line
  pair(left, right) {
    const r = ascii(right)
    const l = ascii(left).slice(0, this.cols - r.length - 1)
    return this.line(l + ' '.repeat(this.cols - l.length - r.length) + r)
  }
  // Fixed-width columns: [[text, width, 'l'|'r'], ...] - the first column takes the remaining space
  row(cells) {
    const fixed = cells.slice(1).reduce((s, c) => s + c[1], 0)
    const out = cells
      .map(([t, w, align], i) => {
        const width = i === 0 ? this.cols - fixed : w
        const s = ascii(t).slice(0, width)
        return align === 'r' ? s.padStart(width) : s.padEnd(width)
      })
      .join('')
    return this.line(out)
  }
  toUint8() {
    return new Uint8Array(this.bytes)
  }
}

// Convert an image into a GS v 0 raster command (black and white, dithered by threshold)
export async function rasterImage(src, widthDots) {
  const img = await new Promise((resolve, reject) => {
    const i = new Image()
    i.onload = () => resolve(i)
    i.onerror = reject
    i.src = src
  })
  const w = Math.ceil(widthDots / 8) * 8
  const h = Math.round((img.height / img.width) * w)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(img, 0, 0, w, h)
  const { data } = ctx.getImageData(0, 0, w, h)

  const bytesPerRow = w / 8
  const out = [GS, 0x76, 0x30, 0, bytesPerRow & 0xff, bytesPerRow >> 8, h & 0xff, h >> 8]
  for (let y = 0; y < h; y++) {
    for (let bx = 0; bx < bytesPerRow; bx++) {
      let byte = 0
      for (let bit = 0; bit < 8; bit++) {
        const p = (y * w + bx * 8 + bit) * 4
        const lum = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]
        if (lum < 128) byte |= 0x80 >> bit
      }
      out.push(byte)
    }
  }
  return out
}

const modeName = (id) => PAYMENT_MODES.find((m) => m.id === id)?.name || id

// Full tax invoice as ESC/POS bytes. `logo` is an optional raster command from rasterImage().
export function buildReceipt(bill, { paperWidth = 80, logo = null, copyLabel = '' } = {}) {
  const b = new Builder(paperColumns(paperWidth))
  const { totals } = bill
  const wide = b.cols >= 48
  const biz = bill.business || {}
  const hasGst = totals.cgst + totals.sgst > 0

  b.raw(CMD.init).raw(CMD.alignCenter)
  if (logo) b.raw(logo).line()
  else b.raw(CMD.boldOn).raw(CMD.sizeDouble).line(String(biz.name || '').toUpperCase()).raw(CMD.sizeNormal).line(String(biz.tagline || '').toUpperCase()).raw(CMD.boldOff)
  if (bill.storeAddress) b.wrap(bill.storeAddress)
  if (bill.storePhone || biz.phone) b.line(`Ph: ${bill.storePhone || biz.phone}`)
  if (biz.gstin) b.line(`GSTIN: ${biz.gstin}`)
  b.raw(CMD.boldOn).line(biz.gstin ? 'TAX INVOICE' : 'INVOICE').raw(CMD.boldOff)
  if (copyLabel) b.line(`(${copyLabel})`)
  b.raw(CMD.alignLeft).rule()

  const date = new Date(bill.date).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })
  b.pair(`Bill No: ${bill.billNo}`, date)
  if (bill.customer) {
    b.line(`Customer: ${bill.customer.name}`)
    b.line(`Phone: ${bill.customer.phone}`)
    if (bill.customer.gstin) b.line(`GSTIN: ${bill.customer.gstin}`)
  } else b.line('Customer: Walk-in')
  if (bill.cashier) b.line(`Billed by: ${bill.cashier.name}`)
  b.rule()

  const itemCols = wide ? [5, 10, 11] : [4, 0, 9]
  const head = wide
    ? [['Item'], ['Qty', itemCols[0], 'r'], ['Rate', itemCols[1], 'r'], ['Amount', itemCols[2], 'r']]
    : [['Item'], ['Qty', itemCols[0], 'r'], ['Amount', itemCols[2], 'r']]
  b.raw(CMD.boldOn).row(head).raw(CMD.boldOff).rule()

  for (const r of totals.rows) {
    b.wrap(r.name)
    const meta = '  ' + [r.hsn && `HSN ${r.hsn}`, r.gst > 0 && `${r.gst}%`].filter(Boolean).join(' ')
    b.row(
      wide
        ? [[meta], [String(r.qty), itemCols[0], 'r'], [num(r.price), itemCols[1], 'r'], [num(r.final), itemCols[2], 'r']]
        : [[meta], [String(r.qty), itemCols[0], 'r'], [num(r.final), itemCols[2], 'r']],
    )
    if (r.staffName) b.line(`  Stylist: ${r.staffName}`)
  }
  b.rule()

  b.pair('Gross amount', num(totals.gross))
  if (totals.discount > 0) b.pair('Discount', '-' + num(totals.discount))
  if (totals.roundOff !== 0) b.pair('Round off', num(totals.roundOff))
  b.raw(CMD.boldOn).raw(CMD.sizeTall).pair('NET AMOUNT', 'Rs.' + num(totals.grandTotal)).raw(CMD.sizeNormal).raw(CMD.boldOff)
  b.line(`Items: ${totals.itemCount}`)
  b.rule()

  if (hasGst) {
  b.raw(CMD.alignCenter).line('GST Summary').raw(CMD.alignLeft)
  const g = wide ? 11 : 7
  b.row([['GST%'], ['Taxable', g + 1, 'r'], ['CGST', g, 'r'], ['SGST', g, 'r']])
  for (const s of totals.gstSummary) {
    b.row([[`${s.rate}%`], [num(s.taxable), g + 1, 'r'], [num(s.cgst), g, 'r'], [num(s.sgst), g, 'r']])
  }
  b.raw(CMD.boldOn).row([['Total'], [num(totals.taxable), g + 1, 'r'], [num(totals.cgst), g, 'r'], [num(totals.sgst), g, 'r']]).raw(CMD.boldOff)
  b.rule()
  }

  for (const p of bill.payments) {
    b.pair(`Paid by ${modeName(p.mode)}`, num(p.amount))
    if (p.edc) b.line(`  Paytm Appr ${p.ref}${p.edc.cardLast4 ? ` Card **${p.edc.cardLast4}` : ''}${p.edc.rrn ? ` RRN ${p.edc.rrn}` : ''}`)
    else if (p.ref) b.line(`  Ref ${p.ref}`)
  }
  if (bill.change > 0) b.pair('Change returned', num(bill.change))
  if (totals.savings > 0) {
    b.rule()
    b.raw(CMD.alignCenter).raw(CMD.boldOn).line(`You saved Rs.${num(totals.savings)} on this bill`).raw(CMD.boldOff)
  }
  b.raw(CMD.alignLeft).rule()
  b.raw(CMD.alignCenter)
  if (biz.receiptFooter) b.wrap(biz.receiptFooter)
  b.raw(CMD.feed(4)).raw(CMD.cut)
  return b.toUint8()
}

export function buildTestPage({ paperWidth = 80, logo = null } = {}) {
  const b = new Builder(paperColumns(paperWidth))
  b.raw(CMD.init).raw(CMD.alignCenter)
  if (logo) b.raw(logo).line()
  b.raw(CMD.boldOn).raw(CMD.sizeDouble).line('TEST PRINT').raw(CMD.sizeNormal).raw(CMD.boldOff)
  b.line('Printer is working')
  b.line(new Date().toLocaleString('en-IN'))
  b.raw(CMD.alignLeft).rule()
  b.line(`Paper: ${paperWidth}mm (${b.cols} characters per line)`)
  b.line('0123456789'.repeat(Math.ceil(b.cols / 10)).slice(0, b.cols))
  b.pair('Left aligned', 'Right aligned')
  b.raw(CMD.boldOn).line('Bold text').raw(CMD.boldOff)
  b.rule()
  b.raw(CMD.feed(4)).raw(CMD.cut)
  return b.toUint8()
}
