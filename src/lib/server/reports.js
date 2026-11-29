import 'server-only'
import { Prisma } from '@/generated/prisma/client'
import { prisma } from '../db'
import { r2 } from '../billing'

const TZ = 'Asia/Kolkata'
const UNITS = { hour: 'YYYY-MM-DD HH24', day: 'YYYY-MM-DD', month: 'YYYY-MM' }
const n = (v) => Number(v || 0)

// Sales summary for [from, to). storeId null = all stores. unit groups the trend.
export async function salesReport({ from, to, storeId, unit, prevFrom, prevTo }) {
  const storeCond = storeId ? Prisma.sql`AND b."storeId" = ${storeId}` : Prisma.empty
  // Cancelled bills are not sales
  const range = (f, t) => Prisma.sql`b."createdAt" >= ${f} AND b."createdAt" < ${t} AND b."cancelledAt" IS NULL ${storeCond}`
  const where = range(from, to)
  const localTime = Prisma.sql`(b."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${TZ}`

  const [totals, prev, genders, cats, products, pays, trend, returns, cancelled, stylists] = await Promise.all([
    prisma.$queryRaw`SELECT count(*)::int AS bills, coalesce(sum(b."grandTotal"),0) AS sales,
        coalesce(sum(b.cgst + b.sgst),0) AS gst, coalesce(sum(b.change),0) AS change,
        coalesce(sum(b.discount),0) AS discount, count(*) FILTER (WHERE b.discount > 0)::int AS "discountBills"
      FROM "Bill" b WHERE ${where}`,
    prevFrom
      ? prisma.$queryRaw`SELECT count(*)::int AS bills, coalesce(sum(b."grandTotal"),0) AS sales FROM "Bill" b WHERE ${range(prevFrom, prevTo)}`
      : Promise.resolve([{ bills: 0, sales: 0 }]),
    prisma.$queryRaw`SELECT b.gender, count(*)::int AS bills, coalesce(sum(b."grandTotal"),0) AS amount
      FROM "Bill" b WHERE ${where} GROUP BY b.gender`,
    prisma.$queryRaw`SELECT l.type, l.category, sum(l.qty)::int AS qty, sum(l.amount) AS amount
      FROM "BillLine" l JOIN "Bill" b ON b.id = l."billId" WHERE ${where} GROUP BY l.type, l.category`,
    prisma.$queryRaw`SELECT l."itemId" AS id, max(l.name) AS name, max(l.category) AS category, sum(l.qty)::int AS qty, sum(l.amount) AS amount
      FROM "BillLine" l JOIN "Bill" b ON b.id = l."billId" WHERE ${where} AND l.type = 'PRODUCT'
      GROUP BY l."itemId" ORDER BY amount DESC`,
    prisma.$queryRaw`SELECT p.mode, sum(p.amount) AS amount
      FROM "Payment" p JOIN "Bill" b ON b.id = p."billId" WHERE ${where} GROUP BY p.mode`,
    prisma.$queryRaw`SELECT to_char(${localTime}, ${UNITS[unit] || UNITS.day}) AS key, count(*)::int AS bills, sum(b."grandTotal") AS amount
      FROM "Bill" b WHERE ${where} GROUP BY key`,
    prisma.$queryRaw`SELECT count(*)::int AS count, coalesce(sum(c.total),0) AS total
      FROM "CreditNote" c WHERE c."createdAt" >= ${from} AND c."createdAt" < ${to}
      ${storeId ? Prisma.sql`AND c."storeId" = ${storeId}` : Prisma.empty}`,
    prisma.$queryRaw`SELECT count(*)::int AS count, coalesce(sum(b."grandTotal"),0) AS total
      FROM "Bill" b WHERE b."createdAt" >= ${from} AND b."createdAt" < ${to} AND b."cancelledAt" IS NOT NULL ${storeCond}`,
    // Services done by each stylist
    prisma.$queryRaw`SELECT s.name, count(DISTINCT b.id)::int AS bills, sum(l.qty)::int AS qty, sum(l.amount) AS amount
      FROM "BillLine" l JOIN "Bill" b ON b.id = l."billId" LEFT JOIN "Staff" s ON s.id = l."staffId"
      WHERE ${where} AND l.type = 'SERVICE' GROUP BY s.name ORDER BY amount DESC`,
  ])

  const t = totals[0]
  const sales = n(t.sales)
  const services = r2(cats.filter((c) => c.type === 'SERVICE').reduce((s, c) => s + n(c.amount), 0))
  const productsTotal = r2(cats.filter((c) => c.type === 'PRODUCT').reduce((s, c) => s + n(c.amount), 0))
  const gender = { male: { amount: 0, bills: 0 }, female: { amount: 0, bills: 0 }, unknown: { amount: 0, bills: 0 } }
  for (const g of genders) gender[g.gender === 'MALE' ? 'male' : g.gender === 'FEMALE' ? 'female' : 'unknown'] = { amount: n(g.amount), bills: g.bills }

  // Cash handed over includes change given back
  const payments = pays
    .map((p) => ({ mode: p.mode, amount: r2(n(p.amount) - (p.mode === 'cash' ? n(t.change) : 0)) }))
    .sort((a, b) => b.amount - a.amount)

  return {
    sales,
    bills: t.bills,
    avg: t.bills ? r2(sales / t.bills) : 0,
    gst: r2(n(t.gst)),
    discount: r2(n(t.discount)),
    discountBills: t.discountBills,
    services,
    products: productsTotal,
    returns: r2(n(returns[0].total)),
    returnCount: returns[0].count,
    cancelled: { count: cancelled[0].count, amount: r2(n(cancelled[0].total)) },
    net: r2(sales - n(returns[0].total)),
    prev: { sales: n(prev[0].sales), bills: prev[0].bills },
    gender,
    categories: cats
      .map((c) => ({ name: c.category, type: c.type === 'PRODUCT' ? 'product' : 'service', qty: c.qty, amount: r2(n(c.amount)) }))
      .sort((a, b) => b.amount - a.amount),
    products_: products.map((p) => ({ id: p.id, name: p.name, category: p.category, qty: p.qty, amount: r2(n(p.amount)) })),
    payments,
    stylists: stylists.map((x) => ({ name: x.name || 'Not selected', bills: x.bills, qty: x.qty, amount: r2(n(x.amount)) })),
    trend: Object.fromEntries(trend.map((x) => [x.key, { amount: r2(n(x.amount)), bills: x.bills }])),
  }
}
