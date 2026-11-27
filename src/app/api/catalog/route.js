import { prisma } from '@/lib/db'
import { resolveStoreId, route } from '@/lib/api'
import { itemDto } from '@/lib/server/dto'

// Items that can be billed, with stock for one store
export const GET = route(async ({ request, user }) => {
  const storeId = resolveStoreId(user, new URL(request.url).searchParams.get('storeId'))
  const [items, stock] = await Promise.all([
    prisma.item.findMany({ where: { active: true }, orderBy: [{ category: 'asc' }, { name: 'asc' }, { price: 'asc' }] }),
    prisma.stock.findMany({ where: { storeId }, select: { itemId: true, qty: true } }),
  ])
  return {
    storeId,
    items: items.map(itemDto),
    stock: Object.fromEntries(stock.map((s) => [s.itemId, s.qty])),
  }
})
