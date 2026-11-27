import { prisma } from '@/lib/db'
import { readJson, resolveStoreId, route } from '@/lib/api'

// Manual "No sale" drawer openings
export const GET = route(
  async () => {
    const logs = await prisma.drawerLog.findMany({ orderBy: { createdAt: 'desc' }, take: 50, include: { user: true } })
    return { logs: logs.map((l) => ({ time: l.createdAt.toISOString(), note: l.note, by: l.user.name, storeId: l.storeId })) }
  },
  { admin: true },
)

export const POST = route(async ({ request, user }) => {
  const body = await readJson(request)
  const storeId = resolveStoreId(user, body.storeId)
  await prisma.drawerLog.create({ data: { userId: user.id, storeId, note: String(body.note || '').slice(0, 120) } })
  return { ok: true }
})
