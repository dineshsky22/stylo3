// Builds the sales report as a PDF in the browser (Reports > Download PDF)
import { jsPDF } from 'jspdf'
import { autoTable } from 'jspdf-autotable'
import { PAYMENT_MODES } from './constants'

const INK = [20, 17, 13]
const GOLD = [184, 137, 46]
const GOLD_LIGHT = [243, 217, 139]
const MUTED = [119, 107, 91]
const CREAM = [250, 243, 226]
const LINE = [221, 208, 184]

// The built-in PDF fonts have no rupee sign, so amounts use "Rs."
const rs = (n) => 'Rs. ' + (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '0%')
const modeName = (id) => PAYMENT_MODES.find((m) => m.id === id)?.name || id

export function downloadReportPdf({ data, range, storeName, business, bills }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const W = doc.internal.pageSize.getWidth()
  const M = 14
  let y = 0

  // ---- Header band ----
  doc.setFillColor(...INK)
  doc.rect(0, 0, W, 30, 'F')
  doc.setTextColor(...GOLD_LIGHT)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(20)
  doc.text((business?.name || 'Stylo 3').toUpperCase(), M, 14)
  doc.setFontSize(8)
  doc.setTextColor(220, 210, 190)
  doc.text((business?.tagline || 'Unisex Salon').toUpperCase(), M, 20, { charSpace: 1.5 })
  doc.setTextColor(255, 255, 255)
  doc.setFontSize(14)
  doc.text('Sales Report', W - M, 12, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.text(`${range.label}  |  ${storeName}`, W - M, 18, { align: 'right' })
  doc.setTextColor(200, 190, 170)
  doc.text(`Generated ${new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`, W - M, 24, { align: 'right' })
  y = 38

  // ---- Summary boxes ----
  const boxes = [
    ['Total sales', rs(data.sales), `${data.bills} bills`],
    ['Average bill', rs(data.avg), 'per bill'],
    ['Services', rs(data.services), pct(data.services, data.services + data.products) + ' of sales'],
    ['Retail products', rs(data.products), pct(data.products, data.services + data.products) + ' of sales'],
    ['Returns', rs(data.returns), `${data.returnCount} credit notes`],
    ['Net sales', rs(data.net), 'after returns'],
  ]
  const bw = (W - M * 2 - 6 * 2) / 3
  const bh = 20
  boxes.forEach(([label, value, sub], i) => {
    const x = M + (i % 3) * (bw + 6)
    const by = y + Math.floor(i / 3) * (bh + 5)
    const main = i === 0
    doc.setFillColor(...(main ? INK : CREAM))
    doc.setDrawColor(...(main ? INK : LINE))
    doc.roundedRect(x, by, bw, bh, 2, 2, 'FD')
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...(main ? [210, 200, 180] : MUTED))
    doc.text(label.toUpperCase(), x + 4, by + 6)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(13)
    doc.setTextColor(...(main ? GOLD_LIGHT : INK))
    doc.text(value, x + 4, by + 13)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...(main ? [210, 200, 180] : MUTED))
    doc.text(sub, x + 4, by + 17.5)
  })
  y += bh * 2 + 5 + 4
  if (data.cancelled?.count) {
    doc.setFontSize(8)
    doc.setTextColor(...MUTED)
    doc.text(`${data.cancelled.count} cancelled bill(s) worth ${rs(data.cancelled.amount)} are not counted in these totals.`, M, y + 2)
    y += 5
  }

  // ---- Tables ----
  const section = (title, head, body, opts = {}) => {
    if (!body.length) return
    if (y > doc.internal.pageSize.getHeight() - 40) {
      doc.addPage()
      y = 18
    }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.setTextColor(...INK)
    doc.text(title, M, y + 6)
    doc.setDrawColor(...GOLD)
    doc.setLineWidth(0.6)
    doc.line(M, y + 8, M + 14, y + 8)
    autoTable(doc, {
      startY: y + 11,
      head: [head],
      body,
      margin: { left: M, right: M },
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 2, textColor: INK, lineColor: LINE, lineWidth: 0.2 },
      headStyles: { fillColor: INK, textColor: GOLD_LIGHT, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [253, 250, 243] },
      ...opts,
    })
    y = doc.lastAutoTable.finalY + 8
  }
  const right = (cols) => Object.fromEntries(cols.map((c) => [c, { halign: 'right' }]))

  const { male, female } = data.gender
  const gTotal = male.amount + female.amount
  section(
    'Men vs Women',
    ['Customer', 'Bills', 'Sales', 'Share', 'Average bill'],
    gTotal
      ? [
          ['Men', male.bills, rs(male.amount), pct(male.amount, gTotal), rs(male.bills ? male.amount / male.bills : 0)],
          ['Women', female.bills, rs(female.amount), pct(female.amount, gTotal), rs(female.bills ? female.amount / female.bills : 0)],
        ]
      : [],
    { columnStyles: right([1, 2, 3, 4]) },
  )

  const trend = data.trend.filter((t) => t.bills > 0)
  section(
    range.unit === 'hour' ? 'Sales by hour' : range.unit === 'month' ? 'Sales by month' : 'Sales by day',
    [range.unit === 'hour' ? 'Time' : range.unit === 'month' ? 'Month' : 'Date', 'Bills', 'Sales'],
    trend.map((t) => [t.long, t.bills, rs(t.amount)]),
    { columnStyles: right([1, 2]) },
  )

  const catTotal = data.services + data.products
  section(
    'Sales by category',
    ['Category', 'Type', 'Qty', 'Sales', 'Share'],
    data.categories.map((c) => [c.name, c.type === 'product' ? 'Retail product' : 'Service', c.qty, rs(c.amount), pct(c.amount, catTotal)]),
    { columnStyles: right([2, 3, 4]) },
  )

  section(
    'Retail products sold',
    ['Product', 'Category', 'Units', 'Sales'],
    data.products_.map((p) => [p.name, p.category, p.qty, rs(p.amount)]),
    { columnStyles: right([2, 3]) },
  )

  const payTotal = data.payments.reduce((s, p) => s + p.amount, 0)
  section(
    'Payment modes',
    ['Mode', 'Amount', 'Share'],
    data.payments.map((p) => [modeName(p.mode), rs(p.amount), pct(p.amount, payTotal)]),
    { columnStyles: right([1, 2]) },
  )

  if (bills?.bills?.length) {
    section(
      `Bills (${bills.count}${bills.count > bills.bills.length ? `, latest ${bills.bills.length} shown` : ''})`,
      ['Bill no', 'Date & time', 'Customer', 'Items', 'Paid by', 'Amount', 'Note'],
      bills.bills.map((b) => [
        b.billNo,
        new Date(b.date).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' }),
        `${b.customer || 'Walk-in'} (${b.gender === 'female' ? 'F' : 'M'})`,
        b.items,
        b.modes.map(modeName).join(', '),
        rs(b.total),
        b.status === 'cancelled' ? 'Cancelled' : b.edited ? 'Edited' : '',
      ]),
      {
        columnStyles: right([3, 5]),
        didParseCell: (h) => {
          if (h.section === 'body' && h.row.raw[6] === 'Cancelled') {
            h.cell.styles.textColor = [185, 28, 28]
            h.cell.styles.fontStyle = h.column.index === 6 ? 'bold' : 'normal'
          }
        },
      },
    )
  }

  if (!data.bills) {
    doc.setFontSize(10)
    doc.setTextColor(...MUTED)
    doc.text('No sales in this period.', M, y + 6)
  }

  // ---- Page footer ----
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    const H = doc.internal.pageSize.getHeight()
    doc.setDrawColor(...LINE)
    doc.setLineWidth(0.2)
    doc.line(M, H - 12, W - M, H - 12)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...MUTED)
    doc.text(`${business?.name || 'Stylo 3'} sales report  |  ${range.label}  |  ${storeName}`, M, H - 7)
    doc.text(`Page ${i} of ${pages}`, W - M, H - 7, { align: 'right' })
  }

  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const last = new Date(range.to.getTime() - 1)
  doc.save(`stylo3-sales-${iso(range.from)}${iso(range.from) !== iso(last) ? `-to-${iso(last)}` : ''}.pdf`)
}

// Every bill in the Bills dialog, with its items and payments (Bills > Download)
export function downloadBillsPdf({ bills, range, storeName, business, filterLabel }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const W = doc.internal.pageSize.getWidth()
  const H = doc.internal.pageSize.getHeight()
  const M = 14
  const list = bills.bills
  const counted = list.filter((b) => b.status !== 'cancelled')
  const total = counted.reduce((s, b) => s + b.total, 0)

  // Header band
  doc.setFillColor(...INK)
  doc.rect(0, 0, W, 30, 'F')
  doc.setTextColor(...GOLD_LIGHT)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(20)
  doc.text((business?.name || 'Stylo 3').toUpperCase(), M, 14)
  doc.setFontSize(8)
  doc.setTextColor(220, 210, 190)
  doc.text((business?.tagline || 'Unisex Salon').toUpperCase(), M, 20, { charSpace: 1.5 })
  doc.setTextColor(255, 255, 255)
  doc.setFontSize(14)
  doc.text('Bills', W - M, 12, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.text(`${range.label}  |  ${storeName}${filterLabel ? `  |  ${filterLabel}` : ''}`, W - M, 18, { align: 'right' })
  doc.setTextColor(200, 190, 170)
  doc.text(`Generated ${new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`, W - M, 24, { align: 'right' })

  // Totals line
  let y = 38
  doc.setFillColor(...CREAM)
  doc.setDrawColor(...LINE)
  doc.roundedRect(M, y, W - M * 2, 14, 2, 2, 'FD')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...INK)
  doc.text(`${list.length} bills`, M + 5, y + 9)
  doc.text(`Total: ${rs(total)}`, W - M - 5, y + 9, { align: 'right' })
  const cancelled = list.length - counted.length
  if (cancelled) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...MUTED)
    doc.text(`${cancelled} cancelled bill(s) shown in red, not in the total`, W / 2, y + 9, { align: 'center' })
  }
  if (bills.count > list.length) {
    doc.setFontSize(8)
    doc.setTextColor(...MUTED)
    doc.text(`Latest ${list.length} of ${bills.count} bills. Choose a shorter period to get all of them.`, M, y + 19)
    y += 5
  }
  y += 22

  for (const b of list) {
    const isCancelled = b.status === 'cancelled'
    const needed = 26 + b.lines.length * 7
    if (y + Math.min(needed, 80) > H - 18) {
      doc.addPage()
      y = 18
    }
    // Bill title row
    doc.setFillColor(...(isCancelled ? [253, 238, 238] : [246, 242, 234]))
    doc.rect(M, y, W - M * 2, 9, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.setTextColor(...(isCancelled ? [185, 28, 28] : INK))
    doc.text(b.billNo, M + 3, y + 6)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    const when = new Date(b.date).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
    const who = `${b.customer || 'Walk-in'} (${b.gender === 'female' ? 'Female' : 'Male'})${b.phone ? ` - ${b.phone}` : ''}`
    doc.text(`${when}   |   ${who}   |   Billed by ${b.cashier}`, M + 30, y + 6)
    const tag = isCancelled ? 'CANCELLED' : b.edited ? 'EDITED' : ''
    if (tag) {
      doc.setFont('helvetica', 'bold')
      doc.text(tag, W - M - 3, y + 6, { align: 'right' })
    }

    autoTable(doc, {
      startY: y + 10,
      head: [['Item', 'Stylist', 'Qty', 'Rate', 'Amount']],
      body: b.lines.map((l) => [l.name, l.stylist || (l.type === 'product' ? 'Retail product' : '-'), l.qty, rs(l.price), rs(l.amount)]),
      foot: [[
        { content: `Paid by ${b.payments.map((p) => `${modeName(p.mode)} ${rs(p.amount)}`).join(' + ')}${b.change > 0 ? `  (change ${rs(b.change)})` : ''}`, colSpan: 3, styles: { fontStyle: 'normal', textColor: MUTED, fontSize: 7.5 } },
        { content: 'Total', styles: { halign: 'right' } },
        { content: rs(b.total), styles: { halign: 'right' } },
      ]],
      margin: { left: M, right: M },
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 8, cellPadding: 1.6, textColor: isCancelled ? [150, 60, 60] : INK, lineColor: LINE, lineWidth: 0.2 },
      headStyles: { fillColor: [255, 255, 255], textColor: MUTED, fontStyle: 'bold', fontSize: 7.5 },
      footStyles: { fillColor: [255, 255, 255], textColor: INK, fontStyle: 'bold' },
      // Same column widths for every bill (page width 182 mm)
      columnStyles: { 0: { cellWidth: 76 }, 1: { cellWidth: 34 }, 2: { halign: 'right', cellWidth: 12 }, 3: { halign: 'right', cellWidth: 30 }, 4: { halign: 'right', cellWidth: 30 } },
    })
    y = doc.lastAutoTable.finalY
    if (isCancelled && b.cancelReason) {
      doc.setFont('helvetica', 'italic')
      doc.setFontSize(7.5)
      doc.setTextColor(185, 28, 28)
      doc.text(`Cancelled: ${b.cancelReason}`, M, y + 4)
      y += 4
    }
    y += 7
  }

  if (!list.length) {
    doc.setFontSize(10)
    doc.setTextColor(...MUTED)
    doc.text('No bills in this period.', M, y + 6)
  }

  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    doc.setDrawColor(...LINE)
    doc.setLineWidth(0.2)
    doc.line(M, H - 12, W - M, H - 12)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...MUTED)
    doc.text(`${business?.name || 'Stylo 3'} bills  |  ${range.label}  |  ${storeName}`, M, H - 7)
    doc.text(`Page ${i} of ${pages}`, W - M, H - 7, { align: 'right' })
  }

  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const last = new Date(range.to.getTime() - 1)
  doc.save(`stylo3-bills-${iso(range.from)}${iso(range.from) !== iso(last) ? `-to-${iso(last)}` : ''}.pdf`)
}
