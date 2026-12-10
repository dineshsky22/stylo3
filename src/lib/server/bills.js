import 'server-only'
import { prisma } from '../db'
import { fail, num } from '../api'
import { calcBill, r2 } from '../billing'
import { PAYMENT_MODES } from '../constants'
import { BILL_INCLUDE, billDto, itemDto } from './dto'
import { docNo, nextNumber } from './counters'
import { giveBackMembership, normCardNo, recordMembershipSpend, spendMembership } from './memberships'

const MODES = PAYMENT_MODES.map((m) => m.id)

// Bill discount: { type: 'percent' | 'flat', value }
function readDiscount(d, gross) {
  if (!d || !Number(d.value)) return { type: 'flat', value: 0 }
  const value = r2(Number(d.value))
  if (!['percent', 'flat'].includes(d.type) || !Number.isFinite(value) || value < 0) fail(400, 'Invalid discount')
  if (d.type === 'percent' && value > 100) fail(400, 'Discount cannot be more than 100%')
  if (d.type === 'flat' && value > gross) fail(400, `Discount cannot be more than the bill amount (₹${gross})`)
  return { type: d.type, value }
}

// Checks the items and payments sent by the browser and works out prices, GST and totals from the database.
// `original` is the bill being edited: its items may be used even if hidden since, at the price and GST they were billed at.
async function prepareBill(input, original = null) {
  const gender = input.gender === 'male' ? 'MALE' : input.gender === 'female' ? 'FEMALE' : fail(400, 'Select Male or Female for this customer')
  const lines = Array.isArray(input.lines) ? input.lines : []
  if (!lines.length) fail(400, 'The bill is empty')
  for (const l of lines) {
    if (!l.itemId || !Number.isInteger(l.qty) || l.qty < 1 || l.qty > 999) fail(400, 'Invalid item quantity')
  }

  const before = {}
  for (const l of original?.lines || []) {
    const b = (before[l.itemId] ||= { prices: new Set(), gst: num(l.gstRate), hsn: l.hsn, name: l.name, category: l.category })
    b.prices.add(num(l.price))
  }

  const ids = [...new Set(lines.map((l) => l.itemId))]
  const items = await prisma.item.findMany({ where: { id: { in: ids } } })
  const byId = Object.fromEntries(items.filter((i) => i.active || before[i.id]).map((i) => [i.id, itemDto(i)]))
  if (lines.some((l) => !byId[l.itemId])) fail(400, 'An item on this bill is no longer available. Remove it and try again.')

  const staffIds = [...new Set(lines.map((l) => l.staffId).filter(Boolean))]
  if (staffIds.length) {
    const keep = new Set(original?.lines.map((l) => l.staffId).filter(Boolean))
    const found = await prisma.staff.findMany({ where: { id: { in: staffIds } }, select: { id: true, active: true } })
    if (found.length !== staffIds.length || found.some((s) => !s.active && !keep.has(s.id))) fail(400, 'Selected stylist is not available')
  }

  const calcLines = lines.map((l, i) => {
    const item = { ...byId[l.itemId] }
    const was = before[item.id]
    // Items already on the edited bill keep the GST and name they were billed with
    if (was) Object.assign(item, { gst: was.gst, hsn: was.hsn, name: was.name, category: was.category })
    let price = item.price
    const asked = l.price === undefined || l.price === null ? null : r2(Number(l.price))
    if (was && asked !== null && was.prices.has(asked)) {
      price = asked // same price as on the original bill, even if the list price changed since
    } else if (item.priceMax !== null) {
      // Range-priced items: the cashier picks the amount, which must stay inside the range
      if (!(asked >= item.price && asked <= item.priceMax)) fail(400, `${item.name}: amount must be between ₹${item.price} and ₹${item.priceMax}`)
      price = asked
    }
    return { ...item, price, key: String(i), qty: l.qty, discount: 0, staffId: l.staffId || null }
  })
  // Every service must say which stylist did it
  const noStylist = calcLines.find((l) => l.type === 'service' && !l.staffId)
  if (noStylist) fail(400, `Select the stylist for ${noStylist.name}`)
  const gross = r2(calcLines.reduce((s, l) => s + l.price * l.qty, 0))
  const totals = calcBill(calcLines, readDiscount(input.discount, gross))

  const payments = (Array.isArray(input.payments) ? input.payments : [])
    .map((p) =>
      p.mode === 'membership'
        ? { mode: p.mode, amount: r2(Number(p.amount)), ref: normCardNo(p.ref).slice(0, 40), meta: null, otpId: p.otpId ? String(p.otpId) : null }
        : { mode: p.mode, amount: r2(Number(p.amount)), ref: String(p.ref || '').trim().slice(0, 40), meta: p.edc || null },
    )
    .filter((p) => p.amount > 0)
  if (!payments.length && totals.grandTotal > 0) fail(400, 'Add a payment') // a fully discounted (free) bill needs none
  if (payments.some((p) => !MODES.includes(p.mode) || !Number.isFinite(p.amount))) fail(400, 'Invalid payment')
  const cards = payments.filter((p) => p.mode === 'membership')
  if (cards.length > 1) fail(400, 'Only one membership card can pay a bill')
  if (cards.some((p) => !p.ref)) fail(400, 'Enter the membership card number')
  const paid = r2(payments.reduce((s, p) => s + p.amount, 0))
  const cash = r2(payments.filter((p) => p.mode === 'cash').reduce((s, p) => s + p.amount, 0))
  const wallet = r2(payments.filter((p) => p.mode === 'wallet').reduce((s, p) => s + p.amount, 0))
  if (paid < totals.grandTotal) fail(400, `Payment is short by ₹${r2(totals.grandTotal - paid)}`)
  const change = r2(paid - totals.grandTotal)
  if (change > cash) fail(400, 'Card/UPI/Wallet/Membership amount cannot be more than the bill amount')

  return { gender, calcLines, byId, totals, payments, wallet, change }
}

// Takes stock, wallet and membership card money and counts the visit.
// `free`: card number -> amount the card may pay without a new OTP (an admin editing a bill already paid by that card).
// Returns the customer (or null) and what was taken from membership cards.
async function applyBill(tx, storeId, prep, customerId, free = {}) {
  let customer = null
  if (customerId) {
    customer = await tx.customer.findUnique({ where: { id: customerId } })
    if (!customer) fail(400, 'Customer not found')
  }
  if (prep.wallet > 0) {
    if (!customer) fail(400, 'Wallet payment needs a customer')
    const res = await tx.customer.updateMany({ where: { id: customer.id, wallet: { gte: prep.wallet } }, data: { wallet: { decrement: prep.wallet } } })
    if (res.count === 0) fail(400, `Wallet balance is only ₹${num(customer.wallet)}`)
  }

  // Take stock out; fails if another counter sold the last units first
  const productQty = {}
  for (const l of prep.calcLines) if (l.type === 'product') productQty[l.id] = (productQty[l.id] || 0) + l.qty
  for (const [itemId, qty] of Object.entries(productQty)) {
    const res = await tx.stock.updateMany({ where: { storeId, itemId, qty: { gte: qty } }, data: { qty: { decrement: qty } } })
    if (res.count === 0) {
      const s = await tx.stock.findUnique({ where: { storeId_itemId: { storeId, itemId } } })
      fail(409, `Only ${s?.qty ?? 0} of ${prep.byId[itemId].name} left in stock`)
    }
  }

  const uses = []
  for (const p of prep.payments) {
    if (p.mode !== 'membership') continue
    const use = await spendMembership(tx, { cardNo: p.ref, amount: p.amount, otpId: p.otpId, free: free[p.ref] || 0 })
    p.ref = use.cardNo
    p.meta = { membershipId: use.membershipId, balanceAfter: use.balanceAfter }
    uses.push(use)
  }

  if (customer) {
    await tx.customer.update({
      where: { id: customer.id },
      data: { visits: { increment: 1 }, ...(customer.gender ? {} : { gender: prep.gender }) },
    })
  }
  return { customer, uses }
}

// Undoes what applyBill did for a saved bill: stock back, wallet and membership card money back, visit removed
async function undoBill(tx, bill, by, note) {
  await giveBackMembership(tx, bill, by, note)
  for (const l of bill.lines) {
    const qty = l.qty - l.returnedQty
    if (l.type !== 'PRODUCT' || qty <= 0) continue
    await tx.stock.upsert({
      where: { storeId_itemId: { storeId: bill.storeId, itemId: l.itemId } },
      update: { qty: { increment: qty } },
      create: { storeId: bill.storeId, itemId: l.itemId, qty },
    })
  }
  if (bill.customerId) {
    const wallet = r2(bill.payments.filter((p) => p.mode === 'wallet').reduce((s, p) => s + num(p.amount), 0))
    if (wallet > 0) await tx.customer.update({ where: { id: bill.customerId }, data: { wallet: { increment: wallet } } })
    await tx.customer.updateMany({ where: { id: bill.customerId, visits: { gt: 0 } }, data: { visits: { decrement: 1 } } })
  }
}

// Bill fields that come from the totals, customer and payments
function billData(prep, customer) {
  const { totals } = prep
  return {
    customerId: customer?.id || null,
    customerName: customer?.name || '',
    customerPhone: customer?.phone || '',
    customerGstin: customer?.gstin || '',
    gender: prep.gender,
    gross: totals.gross,
    discount: totals.discount,
    taxable: totals.taxable,
    cgst: totals.cgst,
    sgst: totals.sgst,
    roundOff: totals.roundOff,
    grandTotal: totals.grandTotal,
    savings: Math.max(0, totals.savings),
    itemCount: totals.itemCount,
    change: prep.change,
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
    payments: { create: prep.payments.map((p) => ({ mode: p.mode, amount: p.amount, ref: p.ref, meta: p.meta ?? undefined })) },
  }
}

// Short summary kept in the bill's history
const snapshot = (b) => ({
  total: num(b.grandTotal),
  discount: num(b.discount),
  customer: b.customerName || 'Walk-in',
  gender: b.gender,
  items: b.lines.map((l) => `${l.name} x${l.qty}`),
  payments: b.payments.map((p) => `${p.mode} ${num(p.amount)}`),
})

// Creates a bill. Prices, GST and totals are always worked out here from the database,
// never taken from the browser.
export async function createBill(user, storeId, input) {
  const prep = await prepareBill(input)
  const bill = await prisma.$transaction(async (tx) => {
    const store = await tx.store.findUnique({ where: { id: storeId } })
    if (!store || !store.active) fail(400, 'Store not found')
    const { customer, uses } = await applyBill(tx, storeId, prep, input.customerId)
    const n = await nextNumber(tx, storeId, 'BILL')
    const created = await tx.bill.create({
      data: { billNo: docNo('', store.code, n), storeId, cashierId: user.id, ...billData(prep, customer) },
      include: BILL_INCLUDE,
    })
    await recordMembershipSpend(tx, created.id, uses, user.name)
    return created
  })
  return billDto(bill)
}

// Loads a bill for an admin change and checks it can still be changed
async function changeableBill(tx, billNo) {
  const bill = await tx.bill.findUnique({
    where: { billNo: String(billNo).trim().toUpperCase() },
    include: { lines: true, payments: true, _count: { select: { creditNotes: true } } },
  })
  if (!bill) fail(404, 'Bill not found')
  if (bill.cancelledAt) fail(400, 'This bill is already cancelled')
  if (bill._count.creditNotes) fail(400, 'Products on this bill were returned, so it cannot be changed')
  return bill
}

// Admin: correct a saved bill. It keeps its number, date and store; stock, wallet and visits are adjusted.
export async function updateBill(user, billNo, input) {
  const original = await changeableBill(prisma, billNo)
  const prep = await prepareBill(input, original)
  const bill = await prisma.$transaction(async (tx) => {
    const current = await changeableBill(tx, billNo)
    // Someone else saved a change after this edit was checked
    if (String(current.editedAt) !== String(original.editedAt)) {
      fail(409, 'This bill was changed by someone else. Open it again.')
    }
    // A card that already paid this bill may pay up to the same amount again without a new OTP
    const free = {}
    for (const p of current.payments) if (p.mode === 'membership') free[p.ref] = r2((free[p.ref] || 0) + num(p.amount))
    await undoBill(tx, current, user.name, `Bill ${current.billNo} edited`)
    const { customer, uses } = await applyBill(tx, current.storeId, prep, input.customerId, free)
    await tx.billLine.deleteMany({ where: { billId: current.id } })
    await tx.payment.deleteMany({ where: { billId: current.id } })
    const now = new Date()
    const after = { total: prep.totals.grandTotal, discount: prep.totals.discount, customer: customer?.name || 'Walk-in', gender: prep.gender, items: prep.totals.rows.map((r) => `${r.name} x${r.qty}`), payments: prep.payments.map((p) => `${p.mode} ${p.amount}`) }
    const entry = { at: now.toISOString(), by: user.name, action: 'edited', reason: String(input.reason || '').trim().slice(0, 200), before: snapshot(current), after }
    const updated = await tx.bill.update({
      where: { id: current.id },
      data: { ...billData(prep, customer), editedAt: now, editedBy: user.name, history: [...(Array.isArray(current.history) ? current.history : []), entry] },
      include: BILL_INCLUDE,
    })
    await recordMembershipSpend(tx, updated.id, uses, user.name)
    return updated
  })
  return billDto(bill)
}

// Admin: cancel a bill. The number stays (so there are no gaps) but it no longer counts as a sale.
export async function cancelBill(user, billNo, reason) {
  const why = String(reason || '').trim().slice(0, 200)
  if (!why) fail(400, 'Enter the reason for cancelling')
  const bill = await prisma.$transaction(async (tx) => {
    const current = await changeableBill(tx, billNo)
    await undoBill(tx, current, user.name, `Bill ${current.billNo} cancelled`)
    const now = new Date()
    const entry = { at: now.toISOString(), by: user.name, action: 'cancelled', reason: why, before: snapshot(current) }
    return tx.bill.update({
      where: { id: current.id },
      data: { cancelledAt: now, cancelledBy: user.name, cancelReason: why, history: [...(Array.isArray(current.history) ? current.history : []), entry] },
      include: BILL_INCLUDE,
    })
  })
  return billDto(bill)
}

// Return retail products from a bill and issue a credit note
export async function createReturn(user, storeId, input) {
  const mode = input.mode
  if (!MODES.includes(mode) || mode === 'membership') fail(400, 'Choose a refund mode')
  const wanted = (Array.isArray(input.lines) ? input.lines : []).filter((l) => Number.isInteger(l.qty) && l.qty > 0)
  if (!wanted.length) fail(400, 'Select at least one item to return')

  return prisma.$transaction(async (tx) => {
    const bill = await tx.bill.findUnique({ where: { id: input.billId }, include: { lines: true, store: true } })
    if (!bill) fail(404, 'Bill not found')
    if (bill.cancelledAt) fail(400, 'This bill was cancelled, so nothing can be returned on it')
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

// Recent bills of a store for Returns (cancelled bills are left out)
export async function recentBills(storeId, take = 8) {
  const list = await prisma.bill.findMany({ where: { storeId, cancelledAt: null }, orderBy: { createdAt: 'desc' }, take, include: BILL_INCLUDE })
  return list.map(billDto)
}

// Admin: bills in a period for the Reports > Bills list
// detail: also send the items and payments of each bill (for the "download all bills" Excel file)
export async function listBills({ from, to, storeId, q, status, detail = false }) {
  const text = String(q || '').trim()
  const where = {
    createdAt: { gte: from, lt: to },
    ...(storeId ? { storeId } : {}),
    ...(status === 'cancelled' ? { cancelledAt: { not: null } } : status === 'active' ? { cancelledAt: null } : status === 'edited' ? { editedAt: { not: null } } : {}),
    ...(text
      ? {
          OR: [
            { billNo: { contains: text, mode: 'insensitive' } },
            { customerName: { contains: text, mode: 'insensitive' } },
            { customerPhone: { contains: text } },
          ],
        }
      : {}),
  }
  const LIMIT = 300
  const [rows, count] = await Promise.all([
    prisma.bill.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: LIMIT,
      select: {
        billNo: true,
        createdAt: true,
        customerName: true,
        customerPhone: true,
        gender: true,
        grandTotal: true,
        discount: true,
        itemCount: true,
        cancelledAt: true,
        editedAt: true,
        store: { select: { name: true } },
        cashier: { select: { name: true } },
        payments: { select: { mode: true } },
        _count: { select: { creditNotes: true } },
        ...(detail
          ? {
              change: true,
              cancelReason: true,
              lines: { orderBy: { id: 'asc' }, select: { name: true, type: true, qty: true, price: true, amount: true, staff: { select: { name: true } } } },
              payments: { select: { mode: true, amount: true } },
            }
          : {}),
      },
    }),
    prisma.bill.count({ where }),
  ])
  return {
    count,
    limit: LIMIT,
    bills: rows.map((b) => ({
      billNo: b.billNo,
      date: b.createdAt.toISOString(),
      store: b.store.name,
      customer: b.customerName || '',
      phone: b.customerPhone || '',
      gender: b.gender === 'MALE' ? 'male' : 'female',
      total: num(b.grandTotal),
      discount: num(b.discount),
      items: b.itemCount,
      cashier: b.cashier?.name || '',
      modes: [...new Set(b.payments.map((p) => p.mode))],
      status: b.cancelledAt ? 'cancelled' : 'active',
      edited: !!b.editedAt,
      returned: b._count.creditNotes > 0,
      ...(detail
        ? {
            change: num(b.change),
            cancelReason: b.cancelReason,
            lines: b.lines.map((l) => ({ name: l.name, type: l.type === 'PRODUCT' ? 'product' : 'service', qty: l.qty, price: num(l.price), amount: num(l.amount), stylist: l.staff?.name || '' })),
            payments: b.payments.map((p) => ({ mode: p.mode, amount: num(p.amount) })),
          }
        : {}),
    })),
  }
}
