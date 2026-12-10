import { prisma } from '@/lib/db'
import { fail, route } from '@/lib/api'

// Remove a held bill when it is resumed
export const DELETE = route(async ({ user, params }) => {
  const h = await prisma.heldBill.findUnique({ where: { id: params.id } })
  if (!h) fail(404, 'Held bill not found')
  if (user.role !== 'admin' && user.storeId && h.storeId !== user.storeId) fail(403, 'This bill belongs to another store')
  await prisma.heldBill.delete({ where: { id: h.id } })
  return { ok: true }
})
