import { fail, reportStoreId, route } from '@/lib/api'
import { listBills } from '@/lib/server/bills'

const date = (v) => {
  const d = v ? new Date(v) : null
  return d && !Number.isNaN(d.getTime()) ? d : null
}

// Admin and manager: bills in a period. ?from=ISO&to=ISO&storeId=&q=&status=all|active|edited|cancelled&detail=1
export const GET = route(
  async ({ request, user }) => {
    const q = new URL(request.url).searchParams
    const from = date(q.get('from'))
    const to = date(q.get('to'))
    if (!from || !to || from >= to) fail(400, 'Invalid date range')
    return listBills({ from, to, storeId: reportStoreId(user, q.get('storeId')), q: q.get('q'), status: q.get('status'), detail: q.get('detail') === '1' })
  },
  { reports: true },
)
