import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import { getSetup } from '@/lib/server/setup'
import AccessApp from '@/components/AccessApp'

export const metadata = { title: 'Users & access · Stylo 3' }

// Admin only: every login that can use the software
export default function AccessPage() {
  return (
    <Suspense fallback={<div className="splash" />}>
      <AdminOnly />
    </Suspense>
  )
}

async function AdminOnly() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (user.role !== 'admin') redirect('/')
  const { stores, business } = await getSetup(user)
  return <AccessApp user={user} stores={stores} business={business} />
}
