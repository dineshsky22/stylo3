import { fail, readJson, route } from '@/lib/api'
import { findBill, updateBill } from '@/lib/server/bills'

export const GET = route(async ({ user, params }) => {
  const bill = await findBill(decodeURIComponent(params.billNo))
  if (!bill) fail(404, 'Bill not found')
  if (user.role !== 'admin' && user.storeId && bill.storeId !== user.storeId) fail(403, `This bill belongs to ${bill.store}`)
  return { bill }
})

// Admin: correct a saved bill (items, customer, payments). The bill number stays the same.
export const PUT = route(
  async ({ request, user, params }) => ({ bill: await updateBill(user, decodeURIComponent(params.billNo), await readJson(request)) }),
  { admin: true },
)
