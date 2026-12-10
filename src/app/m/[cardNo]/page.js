import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import { getBusiness } from '@/lib/server/settings'
import { getMembership } from '@/lib/server/memberships'
import MembershipPage from '@/components/MembershipPage'

export const metadata = { title: 'Membership card · Stylo 3' }

// Opened by scanning the QR code on a membership card. Staff sign in to see the card holder and balance.
export default function CardPage({ params }) {
  return (
    <Suspense fallback={<div className="splash" />}>
      <Card params={params} />
    </Suspense>
  )
}

async function Card({ params }) {
  const { cardNo } = await params
  const no = decodeURIComponent(cardNo)
  const user = await getCurrentUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(`/m/${no}`)}`)
  const [card, business] = await Promise.all([getMembership(no), getBusiness()])
  return <MembershipPage user={user} card={card} cardNo={no} business={business} />
}
