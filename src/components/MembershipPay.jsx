import { useEffect, useState } from 'react'
import { CheckCircle2, Loader2, Send, ShieldCheck } from 'lucide-react'
import { inr } from '@/lib/billing'
import { api } from '@/lib/client-api'
import { cardFromScan } from '@/lib/membership'

// Is this membership payment row ready to save? (card found, enough balance, OTP checked or not needed)
// otp: false when OTP is switched off (no SMS provider set)
export function membershipReady(p, free = {}, otp = true) {
  const amount = Number(p.amount) || 0
  if (amount <= 0) return true
  if (!p.card) return false
  const freeHere = free[p.card.cardNo] || 0
  if (amount <= freeHere) return true
  if (p.card.status !== 'active' || amount > p.card.balance + freeHere) return false
  if (!otp) return true
  return !!p.verified && amount <= p.otpAmount
}

// Membership card part of one payment row: pick the card, send the OTP to the card holder, check the code.
// `free`: card number -> amount it may pay without an OTP (an admin editing a bill this card already paid).
export default function MembershipPay({ payment: p, customer, free = {}, otp = true, onChange, onEnter }) {
  const [cards, setCards] = useState(null)
  const [typed, setTyped] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [wait, setWait] = useState(0)
  const card = p.card
  const amount = Number(p.amount) || 0
  const freeHere = card ? free[card.cardNo] || 0 : 0
  const available = card ? card.balance + freeHere : 0
  const noOtpNeeded = card && amount > 0 && amount <= freeHere
  const verified = p.verified && amount <= p.otpAmount

  const pick = (c) => {
    setError('')
    const most = c.balance + (free[c.cardNo] || 0)
    onChange({ card: c, ref: c.cardNo, otpId: null, verified: false, otpAmount: 0, sentTo: '', testCode: '', ...(amount > most ? { amount: Math.max(0, most) } : {}) })
  }

  // The customer's cards, so the cashier usually just picks one
  useEffect(() => {
    if (!customer?.id) return
    let off = false
    api(`/api/memberships?customerId=${customer.id}`)
      .then((d) => {
        if (off) return
        setCards(d.cards)
        const usable = d.cards.filter((c) => c.status === 'active' || free[c.cardNo])
        if (!p.card && usable.length === 1) pick(usable[0])
      })
      .catch(() => {})
    return () => {
      off = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer?.id])

  useEffect(() => {
    if (wait <= 0) return
    const t = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  const load = async () => {
    const no = cardFromScan(typed) || typed.trim().toUpperCase()
    if (!no) return setError('Type or scan the card number')
    setBusy('load')
    setError('')
    try {
      const { card: c } = await api(`/api/memberships/${encodeURIComponent(no)}`)
      pick(c)
      setTyped('')
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  const sendOtp = async () => {
    setBusy('send')
    setError('')
    setCode('')
    try {
      const d = await api(`/api/memberships/${encodeURIComponent(card.cardNo)}/otp`, { method: 'POST', body: { amount } })
      onChange({ otpId: d.otpId, otpAmount: amount, verified: false, sentTo: d.phone, testCode: d.testCode || '' })
      setWait(30)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  const verify = async () => {
    if (!/^\d{6}$/.test(code)) return setError('Enter the 6-digit OTP')
    setBusy('verify')
    setError('')
    try {
      await api(`/api/memberships/${encodeURIComponent(card.cardNo)}/verify`, { method: 'POST', body: { otpId: p.otpId, code } })
      onChange({ verified: true })
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="mpay">
      {!card ? (
        <>
          {cards?.length > 0 && (
            <div className="mpay-cards">
              {cards.map((c) => {
                const usable = c.status === 'active' || free[c.cardNo]
                return (
                  <button key={c.cardNo} type="button" className="chip" disabled={!usable} onClick={() => pick(c)} title={usable ? '' : c.status}>
                    {c.cardNo} · {inr(c.balance)}
                  </button>
                )
              })}
            </div>
          )}
          <div className="mpay-row">
            <input
              className="ref-input"
              autoFocus
              placeholder="Scan the card QR or type the card number"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  load()
                }
              }}
            />
            <button type="button" className="btn soft sm" onClick={load} disabled={busy === 'load'}>
              {busy === 'load' ? <Loader2 size={14} className="spin" /> : 'Find'}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="mpay-card">
            <div className="grow">
              <b>{card.cardNo}</b> · {card.customer?.name}
              <div className="hint">Balance {inr(card.balance)}{freeHere ? ` + ${inr(freeHere)} from this bill` : ''}</div>
            </div>
            {!p.otpId && !verified && (
              <button type="button" className="btn ghost sm" onClick={() => onChange({ card: null, ref: '', otpId: null, verified: false })}>Change</button>
            )}
          </div>
          {amount > available && <div className="field-error">Card balance is only {inr(available)}</div>}
          {!otp ? (
            amount > 0 && amount <= available && card.status === 'active' && (
              <div className="mpay-ok"><CheckCircle2 size={15} /> {inr(amount)} will be taken from the card · balance after {inr(available - amount)}</div>
            )
          ) : noOtpNeeded ? (
            <div className="mpay-ok"><ShieldCheck size={15} /> Already paid by this card on the bill. No OTP needed.</div>
          ) : verified ? (
            <div className="mpay-ok"><CheckCircle2 size={15} /> OTP verified · {inr(amount)} will be taken from the card</div>
          ) : p.otpId && amount <= p.otpAmount ? (
            <div className="mpay-otp">
              <div className="hint">
                OTP sent to {card.customer?.name}&apos;s mobile {p.sentTo}. Ask the customer for it.
                {p.testCode && <b className="mpay-test"> Test mode, no SMS sent: OTP is {p.testCode}</b>}
              </div>
              <div className="mpay-row">
                <input
                  className="ref-input otp-input"
                  autoFocus
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="6-digit OTP"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      e.stopPropagation()
                      if (verified) onEnter?.()
                      else verify()
                    }
                  }}
                />
                <button type="button" className="btn primary sm" onClick={verify} disabled={busy === 'verify'}>
                  {busy === 'verify' ? <Loader2 size={14} className="spin" /> : 'Verify'}
                </button>
                <button type="button" className="btn ghost sm" onClick={sendOtp} disabled={wait > 0 || busy === 'send'}>
                  {wait > 0 ? `Resend in ${wait}s` : 'Resend'}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn soft sm" onClick={sendOtp} disabled={busy === 'send' || amount <= 0 || amount > available || card.status !== 'active'}>
              {busy === 'send' ? <Loader2 size={14} className="spin" /> : <Send size={14} />} Send OTP for {inr(amount)}
            </button>
          )}
        </>
      )}
      {error && <div className="field-error">{error}</div>}
    </div>
  )
}
