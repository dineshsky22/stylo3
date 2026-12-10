import 'server-only'

// Running document numbers per store: TVM-00001 (bills), CN-TVM-00001 (credit notes), MTVM-00001 (membership cards)
export const docNo = (prefix, code, n) => `${prefix}${code}-${String(n).padStart(5, '0')}`

export async function nextNumber(tx, storeId, kind) {
  const c = await tx.counter.upsert({
    where: { storeId_kind: { storeId, kind } },
    update: { value: { increment: 1 } },
    create: { storeId, kind, value: 1 },
  })
  return c.value
}
