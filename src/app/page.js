import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import { getSetup } from '@/lib/server/setup'
import PosApp from '@/components/PosApp'

// The signed-in user is read per request, so it streams in behind Suspense
export default function Home() {
  return (
    <Suspense fallback={<div className="splash" />}>
      <SignedInApp />
    </Suspense>
  )
}

async function SignedInApp() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const { stores, staff, business } = await getSetup(user)
  return <PosApp user={user} stores={stores} staff={staff} business={business} />
}
