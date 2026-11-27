import { fail, route } from '@/lib/api'
import { findBill } from '@/lib/server/bills'

export const GET = route(async ({ user, params }) => {
  const bill = await findBill(decodeURIComponent(params.billNo))
  if (!bill) fail(404, 'Bill not found')
  if (user.role !== 'admin' && bill.storeId !== user.storeId) fail(403, `This bill belongs to ${bill.store}`)
  return { bill }
})
