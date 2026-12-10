// Fresh start before real use: removes every bill, return, held bill, drawer log, membership card and customer.
// - Products sold on bills that were not cancelled go back into stock (cancelled and returned ones already did).
// - Bill numbers start again from TVM-00001.
// - Keeps items, stock, stylists, logins, stores and settings.
// A JSON backup of everything removed is written first.
// Run: npx tsx prisma/reset-bills.mjs --yes [backup-folder]
import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../src/generated/prisma/client.ts'

if (!process.argv.includes('--yes')) {
  console.log('This deletes all bills and customers. Run again with --yes to continue.')
  process.exit(0)
}
const folder = process.argv.find((a, i) => i > 1 && a !== '--yes') || path.resolve('..', 'backups')

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) })

async function main() {
  // 1. Backup
  const backup = {
    takenAt: new Date().toISOString(),
    database: new URL(process.env.DATABASE_URL).host,
    bills: await prisma.bill.findMany({ include: { lines: true, payments: true } }),
    creditNotes: await prisma.creditNote.findMany(),
    heldBills: await prisma.heldBill.findMany(),
    drawerLogs: await prisma.drawerLog.findMany(),
    customers: await prisma.customer.findMany(),
    memberships: await prisma.membership.findMany({ include: { txns: true } }),
    counters: await prisma.counter.findMany(),
  }
  fs.mkdirSync(folder, { recursive: true })
  const file = path.join(folder, `before-reset-${backup.database.split('.')[0].replace(/[^a-z0-9-]/gi, '-')}-${backup.takenAt.replace(/[:.]/g, '-')}.json`)
  fs.writeFileSync(file, JSON.stringify(backup, null, 2))
  // Never delete anything unless the backup is really on disk
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (saved.bills.length !== backup.bills.length || saved.customers.length !== backup.customers.length) throw new Error('Backup check failed, nothing deleted')
  console.log('Backup saved:', file, `(${fs.statSync(file).size} bytes, ${saved.bills.length} bills, ${saved.customers.length} customers)`)

  // 2. Stock back for products on bills that still count
  const back = {}
  for (const b of backup.bills) {
    if (b.cancelledAt) continue
    for (const l of b.lines) {
      const qty = l.qty - l.returnedQty
      if (l.type !== 'PRODUCT' || qty <= 0) continue
      const k = `${b.storeId}|${l.itemId}`
      back[k] = (back[k] || 0) + qty
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    for (const [k, qty] of Object.entries(back)) {
      const [storeId, itemId] = k.split('|')
      await tx.stock.upsert({ where: { storeId_itemId: { storeId, itemId } }, update: { qty: { increment: qty } }, create: { storeId, itemId, qty } })
    }
    return {
      membershipTxns: (await tx.membershipTxn.deleteMany()).count,
      membershipOtps: (await tx.membershipOtp.deleteMany()).count,
      memberships: (await tx.membership.deleteMany()).count,
      payments: (await tx.payment.deleteMany()).count,
      billLines: (await tx.billLine.deleteMany()).count,
      creditNotes: (await tx.creditNote.deleteMany()).count,
      bills: (await tx.bill.deleteMany()).count,
      heldBills: (await tx.heldBill.deleteMany()).count,
      drawerLogs: (await tx.drawerLog.deleteMany()).count,
      customers: (await tx.customer.deleteMany()).count,
      counters: (await tx.counter.deleteMany()).count,
      stockReturned: Object.values(back).reduce((s, q) => s + q, 0),
    }
  })
  console.log('Removed:', result)
  console.log('Left:', { bills: await prisma.bill.count(), customers: await prisma.customer.count(), items: await prisma.item.count({ where: { active: true } }), stylists: await prisma.staff.count(), users: await prisma.user.count() })
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
