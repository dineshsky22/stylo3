import { fail, route } from '@/lib/api'
import { salesReport } from '@/lib/server/reports'

const date = (v) => {
  const d = v ? new Date(v) : null
  return d && !Number.isNaN(d.getTime()) ? d : null
}

// Admin sales report: ?from=ISO&to=ISO&storeId=&unit=hour|day|month&prevFrom=&prevTo=
export const GET = route(
  async ({ request }) => {
    const q = new URL(request.url).searchParams
    const from = date(q.get('from'))
    const to = date(q.get('to'))
    if (!from || !to || from >= to) fail(400, 'Invalid date range')
    if (to - from > 3 * 366 * 24 * 3600 * 1000) fail(400, 'Choose a range of 3 years or less')
    return salesReport({
      from,
      to,
      storeId: q.get('storeId') || null,
      unit: q.get('unit') || 'day',
      prevFrom: date(q.get('prevFrom')),
      prevTo: date(q.get('prevTo')),
    })
  },
  { admin: true },
)
