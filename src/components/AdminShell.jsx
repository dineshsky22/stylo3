'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import ProfileMenu from '@/components/ProfileMenu'
import SettingsModal from '@/components/SettingsModal'

// Top bar for the separate admin pages (Users & access, Staff), with Back to billing and the profile menu
export default function AdminShell({ user, stores: initialStores, business: initialBusiness, children }) {
  const [stores, setStores] = useState(initialStores)
  const [business, setBusiness] = useState(initialBusiness)
  const [showSettings, setShowSettings] = useState(false)

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' })
    window.location.replace('/login')
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-label="Stylo 3 Unisex Salon">
            <span className="brand-word">STYLO 3</span>
            <span className="brand-tag">UNISEX SALON</span>
          </div>
          <span className="brand-divider" />
          <Link href="/" className="top-btn">
            <ArrowLeft size={16} /> Back to billing
          </Link>
        </div>
        <div className="topbar-right">
          <ProfileMenu user={user} onLogout={logout} onShowSettings={() => setShowSettings(true)} />
        </div>
      </header>

      <main className="reports-page">{typeof children === 'function' ? children({ stores }) : children}</main>

      {showSettings && (
        <SettingsModal
          business={business}
          stores={stores}
          onBusinessSaved={setBusiness}
          onStoreSaved={(s) => setStores((list) => list.map((x) => (x.id === s.id ? { ...x, ...s } : x)))}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  )
}
