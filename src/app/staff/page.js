import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import { getSetup } from '@/lib/server/setup'
import StaffApp from '@/components/StaffApp'

export const metadata = { title: 'Staff · Stylo 3' }

// Admin only: the stylists picked on each service
export default function StaffPage() {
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
  return <StaffApp user={user} stores={stores} business={business} />
}
