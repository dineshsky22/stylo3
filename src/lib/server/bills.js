import 'server-only'
import { prisma } from '../db'
import { fail, num } from '../api'
import { calcBill, r2 } from '../billing'
import { NO_DISCOUNT, PAYMENT_MODES } from '../constants'
import { BILL_INCLUDE, billDto, itemDto } from './dto'

const MODES = PAYMENT_MODES.map((m) => m.id)
const docNo = (prefix, code, n) => `${prefix}${code}-${String(n).padStart(5, '0')}`

async function nextNumber(tx, storeId, kind) {
  const c = await tx.counter.upsert({
    where: { storeId_kind: { storeId, kind } },
    update: { value: { increment: 1 } },
    create: { storeId, kind, value: 1 },
  })
  return c.value
}

// Creates a bill. Prices, GST and totals are always worked out here from the database,
// never taken from the browser.
export async function createBill(user, storeId, input) {
  const gender = input.gender === 'male' ? 'MALE' : input.gender === 'female' ? 'FEMALE' : fail(400, 'Select Male or Female for this customer')
  const lines = Array.isArray(input.lines) ? input.lines : []
  if (!lines.length) fail(400, 'The bill is empty')
  for (const l of lines) {
    if (!l.itemId || !Number.isInteger(l.qty) || l.qty < 1 || l.qty > 999) fail(400, 'Invalid item quantity')
  }

  const items = await prisma.item.findMany({ where: { id: { in: [...new Set(lines.map((l) => l.itemId))] }, active: true } })
  const byId = Object.fromEntries(items.map((i) => [i.id, itemDto(i)]))
  const missing = lines.find((l) => !byId[l.itemId])
  if (missing) fail(400, 'An item on this bill is no longer available. Remove it and try again.')

  const staffIds = [...new Set(lines.map((l) => l.staffId).filter(Boolean))]
  if (staffIds.length) {
    const found = await prisma.staff.count({ where: { id: { in: staffIds }, active: true } })
    if (found !== staffIds.length) fail(400, 'Selected stylist is not available')
  }

  // Range-priced items: the cashier picks the amount, which must stay inside the range
  const calcLines = lines.map((l, i) => {
    const item = byId[l.itemId]
    let price = item.price
    if (item.priceMax !== null) {
      price = Number(l.price)
      if (!(price >= item.price && price <= item.priceMax)) fail(400, `${item.name}: amount must be between ₹${item.price} and ₹${item.priceMax}`)
      price = r2(price)
    }
    return { ...item, price, key: String(i), qty: l.qty, discount: 0, staffId: l.staffId || null }
  })
  const totals = calcBill(calcLines, NO_DISCOUNT)

  // Payments
  const payments = (Array.isArray(input.payments) ? input.payments : [])
    .map((p) => ({ mode: p.mode, amount: r2(Number(p.amount)), ref: String(p.ref || '').trim().slice(0, 40), meta: p.edc || null }))
    .filter((p) => p.amount > 0)
  if (!payments.length) fail(400, 'Add a payment')
  if (payments.some((p) => !MODES.includes(p.mode) || !Number.isFinite(p.amount))) fail(400, 'Invalid payment')
  const paid = r2(payments.reduce((s, p) => s + p.amount, 0))
  const cash = r2(payments.filter((p) => p.mode === 'cash').reduce((s, p) => s + p.amount, 0))
  const wallet = r2(payments.filter((p) => p.mode === 'wallet').reduce((s, p) => s + p.amount, 0))
  if (paid < totals.grandTotal) fail(400, `Payment is short by ₹${r2(totals.grandTotal - paid)}`)
  const over = r2(paid - totals.grandTotal)
  if (over > cash) fail(400, 'Card/UPI/Wallet amount cannot be more than the bill amount')
  const change = over

  const bill = await prisma.$transaction(async (tx) => {
    const store = await tx.store.findUnique({ where: { id: storeId } })
    if (!store || !store.active) fail(400, 'Store not found')

    let customer = null
    if (input.customerId) {
      customer = await tx.customer.findUnique({ where: { id: input.customerId } })
      if (!customer) fail(400, 'Customer not found')
    }
    if (wallet > 0) {
      if (!customer) fail(400, 'Wallet payment needs a customer')
      const res = await tx.customer.updateMany({ where: { id: customer.id, wallet: { gte: wallet } }, data: { wallet: { decrement: wallet } } })
      if (res.count === 0) fail(400, `Wallet balance is only ₹${num(customer.wallet)}`)
    }

    // Take stock out; fails if another counter sold the last units first
    const productQty = {}
    for (const l of calcLines) if (l.type === 'product') productQty[l.id] = (productQty[l.id] || 0) + l.qty
    for (const [itemId, qty] of Object.entries(productQty)) {
      const res = await tx.stock.updateMany({ where: { storeId, itemId, qty: { gte: qty } }, data: { qty: { decrement: qty } } })
      if (res.count === 0) {
        const s = await tx.stock.findUnique({ where: { storeId_itemId: { storeId, itemId } } })
        fail(409, `Only ${s?.qty ?? 0} of ${byId[itemId].name} left in stock`)
      }
    }

    if (customer) {
      await tx.customer.update({
        where: { id: customer.id },
        data: { visits: { increment: 1 }, ...(customer.gender ? {} : { gender }) },
      })
    }

    const n = await nextNumber(tx, storeId, 'BILL')
    return tx.bill.create({
      data: {
        billNo: docNo('', store.code, n),
        storeId,
        customerId: customer?.id || null,
        customerName: customer?.name || '',
        customerPhone: customer?.phone || '',
        customerGstin: customer?.gstin || '',
        gender,
        cashierId: user.id,
        gross: totals.gross,
        discount: totals.discount,
        taxable: totals.taxable,
        cgst: totals.cgst,
        sgst: totals.sgst,
        roundOff: totals.roundOff,
        grandTotal: totals.grandTotal,
        savings: Math.max(0, totals.savings),
        itemCount: totals.itemCount,
        change,
        gstSummary: totals.gstSummary,
        lines: {
          create: totals.rows.map((r) => ({
            itemId: r.id,
            name: r.name,
            type: r.type === 'product' ? 'PRODUCT' : 'SERVICE',
            category: r.category,
            hsn: r.hsn || '',
            gstRate: r.gst,
            qty: r.qty,
            price: r.price,
            mrp: r.mrp,
            amount: r.final,
            taxable: r.taxable,
            tax: r2(r.final - r.taxable),
            staffId: r.staffId,
          })),
        },
        payments: { create: payments.map((p) => ({ mode: p.mode, amount: p.amount, ref: p.ref, meta: p.meta ?? undefined })) },
      },
      include: BILL_INCLUDE,
    })
  })
  return billDto(bill)
}

// Return retail products from a bill and issue a credit note
export async function createReturn(user, storeId, input) {
  const mode = input.mode
  if (!MODES.includes(mode)) fail(400, 'Choose a refund mode')
  const wanted = (Array.isArray(input.lines) ? input.lines : []).filter((l) => Number.isInteger(l.qty) && l.qty > 0)
  if (!wanted.length) fail(400, 'Select at least one item to return')

  return prisma.$transaction(async (tx) => {
    const bill = await tx.bill.findUnique({ where: { id: input.billId }, include: { lines: true, store: true } })
    if (!bill) fail(404, 'Bill not found')
    if (bill.storeId !== storeId) fail(403, 'This bill belongs to another store')
    if (mode === 'wallet' && !bill.customerId) fail(400, 'Wallet refund needs a customer on the bill')

    const out = []
    for (const w of wanted) {
      const line = bill.lines.find((l) => l.id === w.lineId)
      if (!line || line.type !== 'PRODUCT') fail(400, 'Only retail products can be returned')
      if (w.qty > line.qty - line.returnedQty) fail(400, `Only ${line.qty - line.returnedQty} of ${line.name} can be returned`)
      const amount = r2((num(line.amount) / line.qty) * w.qty)
      out.push({ lineId: line.id, itemId: line.itemId, name: line.name, qty: w.qty, amount })
      await tx.billLine.update({ where: { id: line.id }, data: { returnedQty: { increment: w.qty } } })
      await tx.stock.upsert({
        where: { storeId_itemId: { storeId, itemId: line.itemId } },
        update: { qty: { increment: w.qty } },
        create: { storeId, itemId: line.itemId, qty: w.qty },
      })
    }
    const total = r2(out.reduce((s, l) => s + l.amount, 0))
    if (mode === 'wallet') await tx.customer.update({ where: { id: bill.customerId }, data: { wallet: { increment: total } } })

    const n = await nextNumber(tx, storeId, 'CN')
    const cn = await tx.creditNote.create({
      data: {
        cnNo: docNo('CN-', bill.store.code, n),
        storeId,
        billId: bill.id,
        customerId: bill.customerId,
        userId: user.id,
        mode,
        reason: String(input.reason || '').slice(0, 200),
        total,
        lines: out,
      },
    })
    return { cnNo: cn.cnNo, total, mode }
  })
}

export async function findBill(billNo) {
  const b = await prisma.bill.findUnique({ where: { billNo: billNo.trim().toUpperCase() }, include: BILL_INCLUDE })
  return b && billDto(b)
}

export async function recentBills(storeId, take = 8) {
  const list = await prisma.bill.findMany({ where: { storeId }, orderBy: { createdAt: 'desc' }, take, include: BILL_INCLUDE })
  return list.map(billDto)
}
