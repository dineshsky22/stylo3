import { prisma } from '@/lib/db'
import { fail, readJson, route } from '@/lib/api'
import { customerDto } from '@/lib/server/dto'

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/

// Find a customer by mobile number
export const GET = route(async ({ request }) => {
  const phone = new URL(request.url).searchParams.get('phone') || ''
  if (!/^\d{10}$/.test(phone)) fail(400, 'Enter a valid 10-digit mobile number')
  const c = await prisma.customer.findUnique({ where: { phone } })
  return { customer: customerDto(c) }
})

export const POST = route(async ({ request }) => {
  const body = await readJson(request)
  const phone = String(body.phone || '')
  const name = String(body.name || '').trim()
  const gstin = String(body.gstin || '').trim().toUpperCase()
  if (!/^\d{10}$/.test(phone)) fail(400, 'Enter a valid 10-digit mobile number')
  if (!name) fail(400, 'Enter customer name')
  if (!['male', 'female'].includes(body.gender)) fail(400, 'Select Male or Female')
  if (gstin && !GSTIN_RE.test(gstin)) fail(400, 'Invalid GSTIN format')
  if (await prisma.customer.findUnique({ where: { phone } })) fail(409, 'A customer with this number already exists')
  const c = await prisma.customer.create({ data: { phone, name: name.slice(0, 80), gender: body.gender.toUpperCase(), gstin } })
  return { customer: customerDto(c) }
})
