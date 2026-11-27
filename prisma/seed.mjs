// First-time setup for a new database: the two stores, an empty business profile and the first admin login.
// Everything else (stylists, employee logins, GSTIN, addresses, customers) is entered in the app.
// Safe to run again - existing records are left as they are.
// Run: npm run db:seed   (then npm run db:import for the services & products list)
import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../src/generated/prisma/client.ts'

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) })

const STORES = [
  { code: 'KAL', name: 'Kallakurichi' },
  { code: 'VAL', name: 'Valasaravakkam' },
]

// First admin login. Change the password right after the first sign-in (key icon, top right).
const ADMIN = { name: 'Admin', username: 'admin', password: process.env.ADMIN_PASSWORD || 'admin@123' }

async function main() {
  for (const s of STORES) {
    await prisma.store.upsert({ where: { code: s.code }, update: {}, create: { ...s, address: '', phone: '' } })
  }
  await prisma.businessSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } })
  if ((await prisma.user.count({ where: { role: 'ADMIN' } })) === 0) {
    await prisma.user.create({
      data: { name: ADMIN.name, username: ADMIN.username, role: 'ADMIN', passwordHash: await bcrypt.hash(ADMIN.password, 10) },
    })
    console.log(`Admin login created: ${ADMIN.username}`)
  }
  console.log('Setup done:', { stores: await prisma.store.count(), users: await prisma.user.count() })
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
