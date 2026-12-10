import { fail, reportStoreId, route } from '@/lib/api'
import { salesReport } from '@/lib/server/reports'
import { membershipReport } from '@/lib/server/memberships'

const date = (v) => {
  const d = v ? new Date(v) : null
  return d && !Number.isNaN(d.getTime()) ? d : null
}

// Admin and manager sales report: ?from=ISO&to=ISO&storeId=&unit=hour|day|month&prevFrom=&prevTo=
export const GET = route(
  async ({ request, user }) => {
    const q = new URL(request.url).searchParams
    const from = date(q.get('from'))
    const to = date(q.get('to'))
    if (!from || !to || from >= to) fail(400, 'Invalid date range')
    if (to - from > 3 * 366 * 24 * 3600 * 1000) fail(400, 'Choose a range of 3 years or less')
    const storeId = reportStoreId(user, q.get('storeId'))
    const [sales, memberships] = await Promise.all([
      salesReport({ from, to, storeId, unit: q.get('unit') || 'day', prevFrom: date(q.get('prevFrom')), prevTo: date(q.get('prevTo')) }),
      membershipReport({ from, to, storeId }),
    ])
    return { ...sales, memberships }
  },
  { reports: true },
)
