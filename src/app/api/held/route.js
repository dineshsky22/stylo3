import { prisma } from '@/lib/db'
import { fail, readJson, resolveStoreId, route } from '@/lib/api'

const dto = (h) => ({ id: h.id, storeId: h.storeId, time: h.createdAt.toISOString(), by: h.user?.name, ...h.data })

export const GET = route(async ({ request, user }) => {
  const storeId = resolveStoreId(user, new URL(request.url).searchParams.get('storeId'))
  const list = await prisma.heldBill.findMany({ where: { storeId }, orderBy: { createdAt: 'asc' }, include: { user: true } })
  return { held: list.map(dto) }
})

// Park the current bill to finish later
export const POST = route(async ({ request, user }) => {
  const body = await readJson(request)
  const storeId = resolveStoreId(user, body.storeId)
  if (!Array.isArray(body.lines) || !body.lines.length) fail(400, 'The bill is empty')
  const data = { customer: body.customer || null, gender: body.gender || '', lines: body.lines.slice(0, 200), discount: ['percent', 'flat'].includes(body.discount?.type) ? { type: body.discount.type, value: Number(body.discount.value) || 0 } : null }
  const h = await prisma.heldBill.create({ data: { storeId, userId: user.id, data }, include: { user: true } })
  return { held: dto(h) }
})
