'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, IdCard } from 'lucide-react'
import { MembershipDetail } from '@/components/MembershipCard'

// Full page for one membership card (opened from the QR code)
export default function MembershipPage({ user, card: initialCard, cardNo, business }) {
  const [card, setCard] = useState(initialCard)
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
      </header>
      <main className="reports-page">
        <div className="mpage">
          <h1><IdCard size={22} /> Membership card {cardNo}</h1>
          {card ? (
            <MembershipDetail card={card} business={business} admin={user.role === 'admin'} onChanged={setCard} />
          ) : (
            <div className="error">No membership card with the number {cardNo}</div>
          )}
        </div>
      </main>
    </div>
  )
}
