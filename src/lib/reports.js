import { r2 } from './billing'

const DAY = 24 * 3600 * 1000

export const startOfDay = (d) => {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}
const addDays = (d, n) => {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}
// Weeks run Monday to Sunday
const startOfWeek = (d) => {
  const x = startOfDay(d)
  return addDays(x, -((x.getDay() + 6) % 7))
}

const fmt = (d, opts) => d.toLocaleDateString('en-IN', opts)
const HOURS = Array.from({ length: 13 }, (_, i) => 9 + i) // 9 AM to 9 PM

// The date range for a period, with the buckets used by the trend chart
export function periodRange(period, anchor, custom) {
  const a = startOfDay(anchor)
  let from, to, label, unit
  if (period === 'day') {
    from = a
    to = addDays(a, 1)
    label = fmt(a, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })
    unit = 'hour'
  } else if (period === 'week') {
    from = startOfWeek(a)
    to = addDays(from, 7)
    label = `${fmt(from, { day: '2-digit', month: 'short' })} - ${fmt(addDays(to, -1), { day: '2-digit', month: 'short', year: 'numeric' })}`
    unit = 'day'
  } else if (period === 'month') {
    from = new Date(a.getFullYear(), a.getMonth(), 1)
    to = new Date(a.getFullYear(), a.getMonth() + 1, 1)
    label = fmt(from, { month: 'long', year: 'numeric' })
    unit = 'day'
  } else if (period === 'year') {
    from = new Date(a.getFullYear(), 0, 1)
    to = new Date(a.getFullYear() + 1, 0, 1)
    label = String(a.getFullYear())
    unit = 'month'
  } else {
    from = startOfDay(custom.from)
    to = addDays(startOfDay(custom.to), 1)
    label = `${fmt(from, { day: '2-digit', month: 'short', year: 'numeric' })} - ${fmt(addDays(to, -1), { day: '2-digit', month: 'short', year: 'numeric' })}`
    unit = (to - from) / DAY > 62 ? 'month' : 'day'
  }

  const buckets = []
  if (unit === 'hour') {
    for (const h of HOURS) {
      const start = new Date(from)
      start.setHours(h)
      buckets.push({ start, end: new Date(start.getTime() + 3600 * 1000), label: h <= 12 ? `${h === 12 ? 12 : h}${h < 12 ? 'am' : 'pm'}` : `${h - 12}pm`, long: `${fmt(from, { day: '2-digit', month: 'short' })}, ${h}:00 - ${h + 1}:00` })
    }
  } else if (unit === 'day') {
    for (let d = new Date(from); d < to; d = addDays(d, 1)) {
      buckets.push({
        start: d,
        end: addDays(d, 1),
        label: period === 'week' ? fmt(d, { weekday: 'short' }) : String(d.getDate()),
        long: fmt(d, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }),
      })
    }
  } else {
    for (let d = new Date(from.getFullYear(), from.getMonth(), 1); d < to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      buckets.push({
        start: d,
        end: new Date(d.getFullYear(), d.getMonth() + 1, 1),
        label: fmt(d, { month: 'short' }),
        long: fmt(d, { month: 'long', year: 'numeric' }),
      })
    }
  }
  return { from, to, label, unit, buckets }
}

// Same-length period just before this one, for the comparison figure
export function previousRange(period, anchor, custom) {
  const a = startOfDay(anchor)
  if (period === 'day') return periodRange('day', addDays(a, -1))
  if (period === 'week') return periodRange('week', addDays(a, -7))
  if (period === 'month') return periodRange('month', new Date(a.getFullYear(), a.getMonth() - 1, 1))
  if (period === 'year') return periodRange('year', new Date(a.getFullYear() - 1, 0, 1))
  const { from, to } = periodRange('custom', a, custom)
  const len = Math.round((to - from) / DAY)
  return periodRange('custom', a, { from: addDays(from, -len), to: addDays(from, -1) })
}

export const shiftAnchor = (period, anchor, dir) => {
  const a = startOfDay(anchor)
  if (period === 'day') return addDays(a, dir)
  if (period === 'week') return addDays(a, 7 * dir)
  if (period === 'month') return new Date(a.getFullYear(), a.getMonth() + dir, 1)
  return new Date(a.getFullYear() + dir, 0, 1)
}

const pad = (n) => String(n).padStart(2, '0')

// Key matching the server's grouping (local time): hour 'YYYY-MM-DD HH', day 'YYYY-MM-DD', month 'YYYY-MM'
export function bucketKey(d, unit) {
  const ymd = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  if (unit === 'hour') return `${ymd} ${pad(d.getHours())}`
  if (unit === 'month') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
  return ymd
}
