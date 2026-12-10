'use client'

import AdminShell from '@/components/AdminShell'
import StaffManager from '@/components/StaffManager'

// Separate admin page for the stylists, opened from the profile menu
export default function StaffApp({ user, stores, business }) {
  return (
    <AdminShell user={user} stores={stores} business={business}>
      {({ stores: list }) => <StaffManager stores={list} />}
    </AdminShell>
  )
}
