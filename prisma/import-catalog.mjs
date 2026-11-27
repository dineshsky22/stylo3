// Loads the salon's service & product list (prisma/data/catalog.json, made from the client's Excel sheet).
// - Adds every service and product that is not already there (same type, gender, name and price).
// - Hides the old sample items from billing. They are kept because old bills point to them.
// - Product "No. of packs" goes in as stock at the first store (Kallakurichi). Admin can change it in Items.
// Run: npm run db:import
import 'dotenv/config'
import { readFileSync } from 'node:fs'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../src/generated/prisma/client.ts'

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) })
const { items } = JSON.parse(readFileSync(new URL('./data/catalog.json', import.meta.url), 'utf8'))

async function main() {
  const store = await prisma.store.findFirst({ where: { code: 'KAL' } })
  const keep = []
  let added = 0

  for (const i of items) {
    const where = { type: i.type, gender: i.gender, name: i.name, price: i.price, priceMax: i.priceMax ?? null }
    let item = await prisma.item.findFirst({ where })
    if (!item) {
      item = await prisma.item.create({
        data: {
          ...where,
          category: i.category,
          mrp: i.type === 'PRODUCT' ? i.mrp : null,
          gstRate: 0, // GST to be set later
          hsn: '',
          unit: 'pc',
          active: true,
        },
      })
      added++
      if (i.type === 'PRODUCT' && store) {
        await prisma.stock.upsert({
          where: { storeId_itemId: { storeId: store.id, itemId: item.id } },
          update: { qty: i.stock },
          create: { storeId: store.id, itemId: item.id, qty: i.stock },
        })
      }
    }
    keep.push(item.id)
  }

  const hidden = await prisma.item.updateMany({ where: { id: { notIn: keep }, active: true }, data: { active: false } })
  console.log(`Catalog: ${items.length} items in file, ${added} added, ${hidden.count} old items hidden from billing`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
