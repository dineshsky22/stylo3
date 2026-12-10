// One-time change (Nov 2026): the salon now has one branch, Thiruvanmiyur, and gets its stylists.
// - Kallakurichi (KAL) becomes Thiruvanmiyur (TVM). It keeps its stock, bills and logins.
//   Old bills keep their numbers (KAL-00001); new bills continue as TVM-00002, TVM-00003, ...
// - Valasaravakkam (VAL) is removed. If it already has bills it is only hidden, so the bills stay.
// - Adds the salon's stylists.
// Safe to run more than once. Run: npx tsx prisma/setup-thiruvanmiyur.mjs
import 'dotenv/config'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../src/generated/prisma/client.ts'

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) })

const STYLISTS = ['Shajahan Shaji', 'Bhavani', 'Rohini', 'Ranjith', 'Vishnu Varadhan']

async function main() {
  const log = {}
  await prisma.$transaction(async (tx) => {
    // 1. Thiruvanmiyur
    let tvm = await tx.store.findUnique({ where: { code: 'TVM' } })
    if (!tvm) {
      const kal = await tx.store.findUnique({ where: { code: 'KAL' } })
      tvm = kal
        ? await tx.store.update({ where: { id: kal.id }, data: { code: 'TVM', name: 'Thiruvanmiyur', active: true } })
        : await tx.store.create({ data: { code: 'TVM', name: 'Thiruvanmiyur', address: '' } })
      log.thiruvanmiyur = kal ? 'renamed from Kallakurichi' : 'created'
    } else {
      log.thiruvanmiyur = 'already there'
    }

    // 2. Every other store goes away; its logins, stylists and stock move to Thiruvanmiyur
    const others = await tx.store.findMany({
      where: { id: { not: tvm.id } },
      include: { _count: { select: { bills: true, creditNotes: true } }, stock: true },
    })
    for (const s of others) {
      await tx.user.updateMany({ where: { storeId: s.id }, data: { storeId: tvm.id } })
      await tx.staff.updateMany({ where: { storeId: s.id }, data: { storeId: tvm.id } })
      for (const st of s.stock) {
        if (st.qty > 0) {
          await tx.stock.upsert({
            where: { storeId_itemId: { storeId: tvm.id, itemId: st.itemId } },
            update: { qty: { increment: st.qty } },
            create: { storeId: tvm.id, itemId: st.itemId, qty: st.qty },
          })
        }
      }
      await tx.stock.deleteMany({ where: { storeId: s.id } })
      await tx.heldBill.deleteMany({ where: { storeId: s.id } })
      if (s._count.bills || s._count.creditNotes) {
        await tx.store.update({ where: { id: s.id }, data: { active: false } })
        log[s.name] = `hidden (has ${s._count.bills} bills)`
      } else {
        await tx.counter.deleteMany({ where: { storeId: s.id } })
        await tx.drawerLog.deleteMany({ where: { storeId: s.id } })
        await tx.store.delete({ where: { id: s.id } })
        log[s.name] = 'removed'
      }
    }

    // 3. Stylists (work at every store)
    const added = []
    for (const name of STYLISTS) {
      const exists = await tx.staff.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } })
      if (!exists) {
        await tx.staff.create({ data: { name, storeId: null, active: true } })
        added.push(name)
      }
    }
    log.stylistsAdded = added
  })

  const stores = await prisma.store.findMany({ select: { code: true, name: true, active: true } })
  const staff = await prisma.staff.findMany({ where: { active: true }, select: { name: true }, orderBy: { name: 'asc' } })
  console.log(log)
  console.log({ stores, stylists: staff.map((s) => s.name) })
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
