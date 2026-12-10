// Excel downloads for Reports (sales report) and the Bills dialog (all bills)
import ExcelJS from 'exceljs'
import { PAYMENT_MODES } from './constants'

const INK = 'FF14110D'
const GOLD = 'FFF3D98B'
const CREAM = 'FFFAF3E2'
const BAND = 'FFF6F2EA'
const LINE = 'FFDDD0B8'
const RED = 'FFB91C1C'
const MONEY = '"₹"#,##0.00'
const PCT = '0%'
const DATE_TIME = 'dd-mmm-yyyy h:mm AM/PM'

const modeName = (id) => PAYMENT_MODES.find((m) => m.id === id)?.name || id
const share = (a, b) => (b ? a / b : 0)
// Excel has no time zones: write the time as it shows on this computer
const local = (iso) => {
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
}
const border = { top: { style: 'thin', color: { argb: LINE } }, bottom: { style: 'thin', color: { argb: LINE } }, left: { style: 'thin', color: { argb: LINE } }, right: { style: 'thin', color: { argb: LINE } } }

// Title block at the top of a sheet. Returns the next free row.
function titleBlock(ws, title, lines, width) {
  ws.mergeCells(1, 1, 1, width)
  const t = ws.getCell(1, 1)
  t.value = title
  t.font = { bold: true, size: 16, color: { argb: GOLD } }
  t.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INK } }
  t.alignment = { vertical: 'middle', indent: 1 }
  ws.getRow(1).height = 30
  lines.forEach((text, i) => {
    ws.mergeCells(2 + i, 1, 2 + i, width)
    const c = ws.getCell(2 + i, 1)
    c.value = text
    c.font = { color: { argb: 'FF776B5B' }, italic: i === lines.length - 1 }
    c.alignment = { indent: 1 }
  })
  return lines.length + 3
}

// A table with a dark header row. cols: [{ header, key, width, money, pct, date, align }]
function table(ws, startRow, cols, rows, { title, totals, highlight } = {}) {
  let r = startRow
  if (title) {
    const c = ws.getCell(r, 1)
    c.value = title
    c.font = { bold: true, size: 12, color: { argb: INK } }
    r += 1
  }
  cols.forEach((col, i) => {
    const c = ws.getCell(r, i + 1)
    c.value = col.header
    c.font = { bold: true, color: { argb: GOLD } }
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INK } }
    c.alignment = { horizontal: col.money || col.pct || col.num ? 'right' : 'left', vertical: 'middle' }
    c.border = border
  })
  ws.getRow(r).height = 20
  const headerRow = r
  rows.forEach((row, ri) => {
    r += 1
    cols.forEach((col, i) => {
      const c = ws.getCell(r, i + 1)
      c.value = row[col.key] ?? ''
      if (col.money) c.numFmt = MONEY
      if (col.pct) c.numFmt = PCT
      if (col.date) c.numFmt = DATE_TIME
      c.border = border
      c.alignment = { vertical: 'top', wrapText: !!col.wrap, horizontal: col.money || col.pct || col.num ? 'right' : 'left' }
      if (ri % 2) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BAND } }
      if (highlight?.(row)) c.font = { color: { argb: RED } }
    })
  })
  if (totals) {
    r += 1
    cols.forEach((col, i) => {
      const c = ws.getCell(r, i + 1)
      c.value = totals[col.key] ?? ''
      if (col.money) c.numFmt = MONEY
      c.font = { bold: true }
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CREAM } }
      c.border = border
      c.alignment = { horizontal: col.money || col.num ? 'right' : 'left' }
    })
  }
  return { headerRow, lastRow: r, next: r + 2 }
}

function setWidths(ws, widths) {
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w))
}

// One row per bill
function billsSheet(wb, list, heading, subtitle) {
  const ws = wb.addWorksheet('Bills', { views: [{ state: 'frozen', ySplit: 6 }] })
  setWidths(ws, [14, 22, 22, 15, 10, 8, 24, 26, 16, 14, 16, 14, 30])
  const counted = list.filter((b) => b.status !== 'cancelled')
  const start = titleBlock(ws, heading, subtitle, 13)
  const t = table(
    ws,
    start,
    [
      { header: 'Bill no', key: 'billNo' },
      { header: 'Date & time', key: 'date', date: true },
      { header: 'Customer', key: 'customer' },
      { header: 'Mobile', key: 'phone' },
      { header: 'Gender', key: 'gender' },
      { header: 'Items', key: 'items', num: true },
      { header: 'Stylists', key: 'stylists', wrap: true },
      { header: 'Paid by', key: 'paid' },
      { header: 'Billed by', key: 'cashier' },
      { header: 'Discount', key: 'discount', money: true },
      { header: 'Amount', key: 'total', money: true },
      { header: 'Status', key: 'status' },
      { header: 'Note', key: 'note', wrap: true },
    ],
    list.map((b) => ({
      billNo: b.billNo,
      date: local(b.date),
      customer: b.customer || 'Walk-in',
      phone: b.phone || '',
      gender: b.gender === 'female' ? 'Female' : 'Male',
      items: b.items,
      stylists: [...new Set((b.lines || []).map((l) => l.stylist).filter(Boolean))].join(', '),
      paid: b.payments ? b.payments.map((p) => `${modeName(p.mode)} ₹${p.amount.toLocaleString('en-IN')}`).join(' + ') : b.modes.map(modeName).join(', '),
      cashier: b.cashier,
      discount: b.discount || 0,
      total: b.total,
      status: b.status === 'cancelled' ? 'Cancelled' : b.edited ? 'Edited' : 'OK',
      note: b.status === 'cancelled' ? b.cancelReason || '' : b.returned ? 'Products returned' : '',
    })),
    {
      highlight: (row) => row.status === 'Cancelled',
      totals: { billNo: `Total (${counted.length} ${counted.length === 1 ? 'bill' : 'bills'})`, discount: counted.reduce((s, b) => s + (b.discount || 0), 0), total: counted.reduce((s, b) => s + b.total, 0), note: list.length > counted.length ? 'Cancelled bills (in red) are not in the total' : '' },
    },
  )
  ws.autoFilter = { from: { row: t.headerRow, column: 1 }, to: { row: t.lastRow - 1, column: 13 } }
  ws.views = [{ state: 'frozen', ySplit: t.headerRow }]
}

// One row per item on every bill (easy to filter by stylist, item or customer)
function itemsSheet(wb, list, heading, subtitle) {
  const ws = wb.addWorksheet('Bill items')
  setWidths(ws, [14, 22, 22, 10, 46, 15, 18, 8, 14, 14, 12])
  const start = titleBlock(ws, heading, subtitle, 11)
  const rows = []
  for (const b of list) {
    for (const l of b.lines || []) {
      rows.push({
        billNo: b.billNo,
        date: local(b.date),
        customer: b.customer || 'Walk-in',
        gender: b.gender === 'female' ? 'Female' : 'Male',
        item: l.name,
        type: l.type === 'product' ? 'Retail product' : 'Service',
        stylist: l.stylist || '',
        qty: l.qty,
        rate: l.price,
        amount: l.amount,
        status: b.status === 'cancelled' ? 'Cancelled' : '',
      })
    }
  }
  const counted = rows.filter((r) => r.status !== 'Cancelled')
  const t = table(
    ws,
    start,
    [
      { header: 'Bill no', key: 'billNo' },
      { header: 'Date & time', key: 'date', date: true },
      { header: 'Customer', key: 'customer' },
      { header: 'Gender', key: 'gender' },
      { header: 'Item', key: 'item', wrap: true },
      { header: 'Type', key: 'type' },
      { header: 'Stylist', key: 'stylist' },
      { header: 'Qty', key: 'qty', num: true },
      { header: 'Rate', key: 'rate', money: true },
      { header: 'Amount', key: 'amount', money: true },
      { header: 'Bill status', key: 'status' },
    ],
    rows,
    {
      highlight: (row) => row.status === 'Cancelled',
      totals: { billNo: 'Total', qty: counted.reduce((s, r) => s + r.qty, 0), amount: counted.reduce((s, r) => s + r.amount, 0), status: rows.length > counted.length ? 'Cancelled not counted' : '' },
    },
  )
  ws.autoFilter = { from: { row: t.headerRow, column: 1 }, to: { row: t.lastRow - 1, column: 11 } }
  ws.views = [{ state: 'frozen', ySplit: t.headerRow }]
}

async function save(wb, filename) {
  const buf = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const fileDates = (range) => {
  const last = new Date(range.to.getTime() - 1)
  return iso(range.from) + (iso(range.from) !== iso(last) ? `-to-${iso(last)}` : '')
}
const generated = () => `Downloaded on ${new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`

// Reports > Download Excel
export async function downloadReportExcel({ data, range, storeName, business, bills }) {
  const name = business?.name || 'Stylo 3'
  const wb = new ExcelJS.Workbook()
  wb.creator = name
  const subtitle = [`Period: ${range.label}`, `Store: ${storeName}`, generated()]

  const ws = wb.addWorksheet('Summary')
  setWidths(ws, [34, 18, 18, 14, 18])
  let r = titleBlock(ws, `${name} - Sales Report`, subtitle, 5)

  // Key figures
  const total = data.services + data.products
  r = table(
    ws,
    r,
    [
      { header: 'Item', key: 'k' },
      { header: 'Amount', key: 'v', money: true },
      { header: 'Details', key: 'd' },
    ],
    [
      { k: 'Total sales', v: data.sales, d: `${data.bills} ${data.bills === 1 ? 'bill' : 'bills'}` },
      { k: 'Average bill', v: data.avg, d: 'per bill' },
      { k: 'Services', v: data.services, d: `${Math.round(share(data.services, total) * 100)}% of sales` },
      { k: 'Retail products', v: data.products, d: `${Math.round(share(data.products, total) * 100)}% of sales` },
      ...(data.discount > 0 ? [{ k: 'Discounts given', v: data.discount, d: `on ${data.discountBills} ${data.discountBills === 1 ? 'bill' : 'bills'} (already taken off sales)` }] : []),
      { k: 'Returns', v: data.returns, d: `${data.returnCount} credit notes` },
      { k: 'Net sales (after returns)', v: data.net, d: '' },
      ...(data.cancelled?.count ? [{ k: 'Cancelled bills (not counted)', v: data.cancelled.amount, d: `${data.cancelled.count} ${data.cancelled.count === 1 ? 'bill' : 'bills'}` }] : []),
      ...(data.memberships?.sold
        ? [{ k: 'Membership cards sold (money received)', v: data.memberships.received, d: `${data.memberships.sold} ${data.memberships.sold === 1 ? 'card' : 'cards'}, card value ₹${data.memberships.cardValue.toLocaleString('en-IN')}` }]
        : []),
    ],
    { title: 'Key figures' },
  ).next

  const { male, female } = data.gender
  const g = male.amount + female.amount
  r = table(
    ws,
    r,
    [
      { header: 'Customer', key: 'n' },
      { header: 'Sales', key: 'a', money: true },
      { header: 'Bills', key: 'b', num: true },
      { header: 'Share', key: 's', pct: true },
      { header: 'Average bill', key: 'avg', money: true },
    ],
    [
      { n: 'Men', a: male.amount, b: male.bills, s: share(male.amount, g), avg: male.bills ? male.amount / male.bills : 0 },
      { n: 'Women', a: female.amount, b: female.bills, s: share(female.amount, g), avg: female.bills ? female.amount / female.bills : 0 },
    ],
    { title: 'Men vs Women', totals: { n: 'Total', a: g, b: male.bills + female.bills } },
  ).next

  const trend = data.trend.filter((t) => t.bills > 0)
  if (trend.length) {
    r = table(
      ws,
      r,
      [
        { header: range.unit === 'hour' ? 'Time' : range.unit === 'month' ? 'Month' : 'Date', key: 'd' },
        { header: 'Sales', key: 'a', money: true },
        { header: 'Bills', key: 'b', num: true },
      ],
      trend.map((t) => ({ d: t.long, a: t.amount, b: t.bills })),
      { title: range.unit === 'hour' ? 'Sales by hour' : range.unit === 'month' ? 'Sales by month' : 'Sales by day', totals: { d: 'Total', a: data.sales, b: data.bills } },
    ).next
  }

  if (data.stylists?.length) {
    const st = data.stylists.reduce((s, x) => s + x.amount, 0)
    r = table(
      ws,
      r,
      [
        { header: 'Stylist', key: 'n' },
        { header: 'Service sales', key: 'a', money: true },
        { header: 'Services', key: 'q', num: true },
        { header: 'Share', key: 's', pct: true },
        { header: 'Customers (bills)', key: 'b', num: true },
      ],
      data.stylists.map((x) => ({ n: x.name, a: x.amount, q: x.qty, s: share(x.amount, st), b: x.bills })),
      { title: 'Sales by stylist', totals: { n: 'Total', a: st, q: data.stylists.reduce((s, x) => s + x.qty, 0) } },
    ).next
  }

  if (data.categories.length) {
    r = table(
      ws,
      r,
      [
        { header: 'Category', key: 'n' },
        { header: 'Sales', key: 'a', money: true },
        { header: 'Qty', key: 'q', num: true },
        { header: 'Share', key: 's', pct: true },
        { header: 'Type', key: 't' },
      ],
      data.categories.map((c) => ({ n: c.name, a: c.amount, q: c.qty, s: share(c.amount, total), t: c.type === 'product' ? 'Retail product' : 'Service' })),
      { title: 'Sales by category', totals: { n: 'Total', a: total } },
    ).next
  }

  if (data.products_.length) {
    r = table(
      ws,
      r,
      [
        { header: 'Retail product', key: 'n', wrap: true },
        { header: 'Sales', key: 'a', money: true },
        { header: 'Units sold', key: 'q', num: true },
        { header: 'Category', key: 'c' },
      ],
      data.products_.map((p) => ({ n: p.name, a: p.amount, q: p.qty, c: p.category })),
      { title: 'Retail products sold', totals: { n: 'Total', a: data.products, q: data.products_.reduce((s, p) => s + p.qty, 0) } },
    ).next
  }

  if (data.payments.length) {
    const pt = data.payments.reduce((s, p) => s + p.amount, 0)
    table(
      ws,
      r,
      [
        { header: 'Payment mode', key: 'n' },
        { header: 'Amount', key: 'a', money: true },
        { header: 'Share', key: 's', pct: true },
      ],
      data.payments.map((p) => ({ n: modeName(p.mode), a: p.amount, s: share(p.amount, pt) })),
      { title: 'Payment modes', totals: { n: 'Total', a: pt } },
    )
  }

  if (bills?.bills) {
    billsSheet(wb, bills.bills, `${name} - Bills`, subtitle)
    itemsSheet(wb, bills.bills, `${name} - Bill items`, subtitle)
  }
  await save(wb, `stylo3-sales-${fileDates(range)}.xlsx`)
}

// Reports > View Bills > Download
export async function downloadBillsExcel({ bills, range, storeName, business, filterLabel }) {
  const name = business?.name || 'Stylo 3'
  const wb = new ExcelJS.Workbook()
  wb.creator = name
  const subtitle = [`Period: ${range.label}`, `Store: ${storeName}${filterLabel ? `  |  Filter: ${filterLabel}` : ''}`, generated()]
  billsSheet(wb, bills.bills, `${name} - Bills`, subtitle)
  itemsSheet(wb, bills.bills, `${name} - Bill items`, subtitle)
  await save(wb, `stylo3-bills-${fileDates(range)}.xlsx`)
}
