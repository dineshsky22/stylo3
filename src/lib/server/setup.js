import 'server-only'
import { prisma } from '../db'
import { getBusiness } from './settings'

// User, business details, stores and stylists, loaded when the app opens
export async function getSetup(user) {
  const [business, stores, staff] = await Promise.all([
    getBusiness(),
    prisma.store.findMany({
      where: { active: true, ...(user.role !== 'admin' && user.storeId ? { id: user.storeId } : {}) },
      orderBy: { createdAt: 'asc' },
      select: { id: true, code: true, name: true, address: true, phone: true },
    }),
    prisma.staff.findMany({ where: { active: true, removedAt: null }, orderBy: { name: 'asc' }, select: { id: true, name: true, storeId: true } }),
  ])
  return { user, business, stores, staff }
}
