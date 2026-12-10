import 'server-only'
import { num } from '../api'

export const toType = (t) => (t === 'PRODUCT' ? 'product' : 'service')
export const toGender = (g) => (g ? g.toLowerCase() : null)

export function itemDto(i) {
  return {
    id: i.id,
    type: toType(i.type),
    gender: i.gender ? i.gender.toLowerCase() : 'unisex', // men | women | unisex
    name: i.name,
    category: i.category,
    price: num(i.price),
    priceMax: num(i.priceMax), // null = fixed price
    mrp: num(i.mrp),
    gst: num(i.gstRate),
    hsn: i.hsn,
    sku: i.sku || '',
    barcode: i.barcode || '',
    unit: i.unit,
    active: i.active,
  }
}

export function customerDto(c) {
  if (!c) return null
  return {
    id: c.id,
    phone: c.phone,
    name: c.name,
    gender: toGender(c.gender),
    gstin: c.gstin,
    wallet: num(c.wallet),
    visits: c.visits,
  }
}

// Bill in the shape the receipt and returns screens use
export function billDto(b) {
  const rows = b.lines.map((l) => ({
    key: l.id,
    id: l.itemId,
    name: l.name,
    type: toType(l.type),
    category: l.category,
    hsn: l.hsn,
    gst: num(l.gstRate),
    qty: l.qty,
    price: num(l.price),
    mrp: num(l.mrp),
    final: num(l.amount),
    taxable: num(l.taxable),
    staffId: l.staffId,
    staffName: l.staff?.name || null,
    discount: 0,
  }))
  return {
    id: b.id,
    billNo: b.billNo,
    date: b.createdAt.toISOString(),
    storeId: b.storeId,
    store: b.store?.name,
    storeAddress: b.store?.address,
    storePhone: b.store?.phone,
    customer: b.customerName ? { name: b.customerName, phone: b.customerPhone, gstin: b.customerGstin, id: b.customerId } : null,
    gender: toGender(b.gender),
    cashier: b.cashier ? { id: b.cashier.id, name: b.cashier.name } : null,
    totals: {
      rows,
      gross: num(b.gross),
      discount: num(b.discount),
      savings: num(b.savings),
      gstSummary: b.gstSummary,
      taxable: num(b.taxable),
      cgst: num(b.cgst),
      sgst: num(b.sgst),
      roundOff: num(b.roundOff),
      grandTotal: num(b.grandTotal),
      itemCount: b.itemCount,
    },
    payments: b.payments.map((p) => ({
      mode: p.mode,
      amount: num(p.amount),
      ...(p.ref ? { ref: p.ref } : {}),
      ...(p.meta ? (p.mode === 'membership' ? { card: { balanceAfter: num(p.meta.balanceAfter) } } : { edc: p.meta }) : {}),
    })),
    change: num(b.change),
    returned: Object.fromEntries(b.lines.filter((l) => l.returnedQty > 0).map((l) => [l.id, l.returnedQty])),
    cancelled: b.cancelledAt ? { at: b.cancelledAt.toISOString(), by: b.cancelledBy, reason: b.cancelReason } : null,
    edited: b.editedAt ? { at: b.editedAt.toISOString(), by: b.editedBy } : null,
    history: Array.isArray(b.history) ? b.history : [],
    hasReturns: (b._count?.creditNotes ?? 0) > 0,
  }
}

export const BILL_INCLUDE = {
  store: true,
  cashier: true,
  payments: true,
  _count: { select: { creditNotes: true } },
  lines: { include: { staff: true }, orderBy: { id: 'asc' } },
}
