import 'server-only'
import { prisma } from '../db'
import { fail } from '../api'
import { GST_RATES } from '../constants'
import { itemDto } from './dto'

// Validates the item form. Returns clean data for Prisma.
async function clean(body, id) {
  const type = body.type === 'product' ? 'PRODUCT' : body.type === 'service' ? 'SERVICE' : fail(400, 'Choose service or product')
  const name = String(body.name || '').trim()
  const category = String(body.category || '').trim()
  const gender = { men: 'MEN', women: 'WOMEN', unisex: 'UNISEX' }[body.gender] || fail(400, 'Choose Men, Women or Unisex')
  const price = Number(body.price)
  const priceMax = body.priceMax === '' || body.priceMax === null || body.priceMax === undefined ? null : Number(body.priceMax)
  const mrp = body.mrp === '' || body.mrp === null || body.mrp === undefined ? null : Number(body.mrp)
  const gst = Number(body.gst)
  const hsn = String(body.hsn || '').trim()
  const sku = String(body.sku || '').trim() || null
  const barcode = String(body.barcode || '').trim() || null

  if (!name) fail(400, 'Name is required')
  if (!category) fail(400, 'Category is required')
  if (!(price > 0)) fail(400, 'Enter a selling price above 0')
  if (priceMax !== null && !(priceMax > price)) fail(400, 'Price range "up to" must be more than the starting price')
  if (type === 'PRODUCT' && priceMax !== null) fail(400, 'Products have one fixed price')
  if (!GST_RATES.includes(gst)) fail(400, 'Choose a valid GST rate')
  if (hsn && !/^\d{4,8}$/.test(hsn)) fail(400, 'HSN/SAC should be 4 to 8 digits')
  if (type === 'PRODUCT') {
    if (mrp !== null && !(mrp > 0)) fail(400, 'Enter a valid MRP')
    if (mrp !== null && mrp < price) fail(400, 'MRP cannot be less than the selling price')
    if (barcode && !/^[0-9A-Za-z-]{4,20}$/.test(barcode)) fail(400, 'Barcode should be 4-20 letters or digits')
  }

  const notMe = id ? { NOT: { id } } : {}
  // The same name may exist at different prices (e.g. by hair length), but not twice at the same price
  if (await prisma.item.findFirst({ where: { type, gender, name: { equals: name, mode: 'insensitive' }, price, ...notMe } })) fail(409, 'This item already exists at the same price')
  if (type === 'PRODUCT' && sku && (await prisma.item.findFirst({ where: { sku: { equals: sku, mode: 'insensitive' }, ...notMe } }))) fail(409, 'SKU is already used by another item')
  if (type === 'PRODUCT' && barcode && (await prisma.item.findFirst({ where: { barcode, ...notMe } }))) fail(409, 'Barcode is already used by another item')

  return {
    type,
    gender: type === 'PRODUCT' ? 'UNISEX' : gender,
    priceMax: type === 'PRODUCT' ? null : priceMax,
    name: name.slice(0, 100),
    category: category.slice(0, 50),
    price,
    mrp: type === 'PRODUCT' ? (mrp ?? price) : null,
    gstRate: gst,
    hsn,
    sku: type === 'PRODUCT' ? sku : null,
    barcode: type === 'PRODUCT' ? barcode : null,
    unit: type === 'PRODUCT' ? String(body.unit || 'pc').slice(0, 10) : 'pc',
    active: body.active !== false,
  }
}

// stock: { [storeId]: qty }
async function saveStock(tx, itemId, stock) {
  if (!stock) return
  for (const [storeId, qty] of Object.entries(stock)) {
    if (!Number.isInteger(qty) || qty < 0 || qty > 100000) fail(400, 'Stock must be a whole number')
    await tx.stock.upsert({ where: { storeId_itemId: { storeId, itemId } }, update: { qty }, create: { storeId, itemId, qty } })
  }
}

export async function listItems() {
  const items = await prisma.item.findMany({ orderBy: [{ category: 'asc' }, { name: 'asc' }, { price: 'asc' }], include: { stock: true } })
  return items.map((i) => ({ ...itemDto(i), stock: Object.fromEntries(i.stock.map((s) => [s.storeId, s.qty])) }))
}

export async function createItem(body) {
  const data = await clean(body)
  return prisma.$transaction(async (tx) => {
    const item = await tx.item.create({ data })
    if (data.type === 'PRODUCT') await saveStock(tx, item.id, body.stock)
    return itemDto(item)
  })
}

export async function updateItem(id, body) {
  const existing = await prisma.item.findUnique({ where: { id } })
  if (!existing) fail(404, 'Item not found')
  // Quick show/hide toggle
  if (Object.keys(body).length === 1 && 'active' in body) {
    return itemDto(await prisma.item.update({ where: { id }, data: { active: !!body.active } }))
  }
  const data = await clean({ ...body, type: existing.type === 'PRODUCT' ? 'product' : 'service' }, id)
  return prisma.$transaction(async (tx) => {
    const item = await tx.item.update({ where: { id }, data })
    if (data.type === 'PRODUCT') await saveStock(tx, id, body.stock)
    return itemDto(item)
  })
}
