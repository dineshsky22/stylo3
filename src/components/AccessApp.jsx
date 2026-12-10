'use client'

import AccessManager from '@/components/AccessManager'
import AdminShell from '@/components/AdminShell'

// Separate admin page for logins, opened from the profile menu
export default function AccessApp({ user, stores, business }) {
  return (
    <AdminShell user={user} stores={stores} business={business}>
      {({ stores: list }) => <AccessManager me={user} stores={list} />}
    </AdminShell>
  )
}
