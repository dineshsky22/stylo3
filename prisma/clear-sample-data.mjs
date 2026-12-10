// One-time clean-up before real use: removes every sample / test record so only real data remains.
// Removes: all bills, returns, held bills and drawer logs; sample customers; sample stylists;
// demo employee logins (preethi, karthik); hidden sample items; placeholder GSTIN, phone and addresses.
// Keeps: the two stores, the admin login and the services & products list from the salon's sheet.
// Bill numbers start again from TVM-00001.
// Run: npx tsx prisma/clear-sample-data.mjs --yes
import 'dotenv/config'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../src/generated/prisma/client.ts'

if (!process.argv.includes('--yes')) {
  console.log('This deletes all bills, customers and sample data. Run again with --yes to continue.')
  process.exit(0)
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) })

async function main() {
  const result = await prisma.$transaction(async (tx) => {
    const r = {}
    r.membershipTxns = (await tx.membershipTxn.deleteMany()).count
    r.membershipOtps = (await tx.membershipOtp.deleteMany()).count
    r.memberships = (await tx.membership.deleteMany()).count
    r.payments = (await tx.payment.deleteMany()).count
    r.billLines = (await tx.billLine.deleteMany()).count
    r.creditNotes = (await tx.creditNote.deleteMany()).count
    r.bills = (await tx.bill.deleteMany()).count
    r.heldBills = (await tx.heldBill.deleteMany()).count
    r.drawerLogs = (await tx.drawerLog.deleteMany()).count
    r.counters = (await tx.counter.deleteMany()).count
    r.customers = (await tx.customer.deleteMany()).count
    r.stylists = (await tx.staff.deleteMany()).count
    const demoUsers = await tx.user.findMany({ where: { username: { in: ['preethi', 'karthik'] } }, select: { id: true } })
    await tx.session.deleteMany({ where: { userId: { in: demoUsers.map((u) => u.id) } } })
    r.demoLogins = (await tx.user.deleteMany({ where: { id: { in: demoUsers.map((u) => u.id) } } })).count
    const hidden = await tx.item.findMany({ where: { active: false }, select: { id: true } })
    await tx.stock.deleteMany({ where: { itemId: { in: hidden.map((i) => i.id) } } })
    r.sampleItems = (await tx.item.deleteMany({ where: { id: { in: hidden.map((i) => i.id) } } })).count
    await tx.businessSettings.upsert({
      where: { id: 1 },
      update: { gstin: '', phone: '', receiptFooter: 'Thank you! Visit again.' },
      create: { id: 1 },
    })
    await tx.store.updateMany({ data: { address: '', phone: '' } })
    return r
  })
  console.log('Removed:', result)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
