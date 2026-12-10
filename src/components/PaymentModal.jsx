import { useEffect, useState } from 'react'
import { Banknote, CreditCard, IdCard, Plus, Smartphone, Wallet, X } from 'lucide-react'
import { PAYMENT_MODES } from '@/lib/constants'
import { inr } from '@/lib/billing'
import { paytmReady } from '@/devices/paytmEdc'
import PaytmEdcPay from './PaytmEdcPay'
import MembershipPay, { membershipReady } from './MembershipPay'

const MODE_ICON = { cash: Banknote, card: CreditCard, upi: Smartphone, wallet: Wallet, membership: IdCard }

// Common notes a customer hands over for the given amount
const cashSuggestions = (amount) => {
  const s = new Set([amount])
  for (const step of [50, 100, 500, 2000]) s.add(Math.ceil(amount / step) * step)
  return [...s].filter((v) => v >= amount).sort((a, b) => a - b).slice(0, 4)
}

// membershipFree: card number -> amount it may pay without a new OTP (admin editing a bill that card already paid)
// modes: payment mode ids to offer (a membership card itself is paid by cash, card or UPI only)
// membershipOtp: paying with a membership card needs an OTP (on when an SMS provider is set)
export default function PaymentModal({ amount, customer, cardSettings = {}, membershipFree = {}, membershipOtp = true, modes, title = 'Collect payment', onClose, onComplete }) {
  const modeList = modes ? PAYMENT_MODES.filter((m) => modes.includes(m.id)) : PAYMENT_MODES
  const [payments, setPayments] = useState([{ mode: 'cash', amount }])
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  const paid = payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
  const balance = Math.round((amount - paid) * 100) / 100
  const cashGiven = payments.filter((p) => p.mode === 'cash').reduce((s, p) => s + (Number(p.amount) || 0), 0)
  const change = balance < 0 ? Math.min(-balance, cashGiven) : 0
  const walletUsed = payments.filter((p) => p.mode === 'wallet').reduce((s, p) => s + (Number(p.amount) || 0), 0)
  const walletOk = walletUsed <= (customer?.wallet || 0)
  const overpaidNonCash = balance < 0 && -balance > cashGiven
  // Card/UPI rows that are charged on the connected Paytm machine
  const usePaytm = paytmReady(cardSettings)
  const viaEdc = (p) => usePaytm && (p.mode === 'card' || p.mode === 'upi')
  const edcApproved = (p) => p.edc?.status === 'COMPLETED'
  const edcRunning = payments.some((p) => ['SENDING', 'IN_QUEUE', 'PENDING'].includes(p.edc?.status))
  const edcTaken = payments.some(edcApproved)
  const locked = edcRunning || edcTaken
  const hasCode = (p) => (p.ref || '').trim().length >= 4

  // Every card/UPI row on the Paytm machine must be approved (or have a manually typed code).
  // Without the machine link, card rows need the approval code from the slip.
  const edcPending = payments.some((p) => viaEdc(p) && Number(p.amount) > 0 && !edcApproved(p) && !hasCode(p))
  const cardRefMissing =
    !usePaytm && cardSettings.requireRef && payments.some((p) => p.mode === 'card' && Number(p.amount) > 0 && !hasCode(p))
  // Membership rows need the card and a checked OTP
  const membershipPending = payments.some((p) => p.mode === 'membership' && !membershipReady(p, membershipFree, membershipOtp))
  const canComplete = balance <= 0 && walletOk && !overpaidNonCash && !cardRefMissing && !edcPending && !membershipPending
  const needsRef = (mode) => (mode === 'card' && cardSettings.requireRef) || (mode === 'upi' && cardSettings.upiRef)
  const [orderId] = useState(() => `S3${Date.now()}`)

  const close = () => {
    if (edcRunning) return window.alert('A payment is in progress on the Paytm machine. Cancel it first.')
    if (edcTaken && !window.confirm('Payment was already taken on the Paytm machine. Close without saving the bill?')) return
    onClose()
  }

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const single = payments.length === 1 ? payments[0].mode : null
  const setRow = (i, patch) => setPayments((ps) => ps.map((p, idx) => (idx === i ? { ...p, ...patch } : p)))
  const walletDisabled = !customer?.wallet

  const addSplit = () => {
    const used = payments.map((p) => p.mode)
    const next = modeList.find((m) => !used.includes(m.id) && !(m.id === 'wallet' && walletDisabled))
    if (next) setPayments([...payments, { mode: next.id, amount: Math.max(balance, 0) }])
  }

  const complete = async () => {
    if (!canComplete || saving) return
    setSaving(true)
    setSaveError('')
    const err = await onComplete(
      payments
        .filter((p) => Number(p.amount) > 0)
        .map((p) => {
          const out = { mode: p.mode, amount: Number(p.amount) }
          if (p.mode === 'membership') return { ...out, ref: p.card?.cardNo || '', otpId: p.otpId || null }
          if (viaEdc(p) && edcApproved(p)) {
            const { approvalCode, rrn, cardLast4, payMode, requestId } = p.edc
            return { ...out, ref: approvalCode, edc: { provider: 'Paytm', approvalCode, rrn, cardLast4, payMode, requestId } }
          }
          if ((needsRef(p.mode) || viaEdc(p)) && p.ref?.trim()) out.ref = p.ref.trim()
          return out
        }),
    )
    setSaving(false)
    if (err) setSaveError(err)
  }

  return (
    <div className="overlay" onClick={close}>
      <div className="modal pay-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={close}><X size={18} /></button>
        </div>

        <div className="pay-hero">
          <div className="pay-label">Amount due</div>
          <div className="pay-amount">{inr(amount)}</div>
          {customer && <div className="pay-cust">{customer.name} · {customer.phone}</div>}
        </div>

        <div className="mode-tiles" style={{ gridTemplateColumns: `repeat(${modeList.length}, 1fr)` }}>
          {modeList.map((m) => {
            const Icon = MODE_ICON[m.id]
            const disabled = locked || (m.id === 'wallet' && walletDisabled)
            return (
              <button
                key={m.id}
                className={'mode-tile' + (single === m.id ? ' active' : '')}
                disabled={disabled}
                onClick={() => setPayments([{ mode: m.id, amount: m.id === 'wallet' ? Math.min(amount, customer.wallet) : amount }])}
              >
                <Icon size={22} />
                <span>{m.name}</span>
                {m.id === 'wallet' && customer && <small>{inr(customer.wallet)}</small>}
              </button>
            )
          })}
        </div>

        {single === 'cash' && (
          <div className="cash-quick">
            <span className="hint">Cash received</span>
            <div className="cash-chips">
              {cashSuggestions(amount).map((v) => (
                <button key={v} className={'chip' + (Number(payments[0].amount) === v ? ' active' : '')} onClick={() => setRow(0, { amount: v })}>
                  {v === amount ? 'Exact' : inr(v).replace('.00', '')}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="pay-rows">
          {payments.map((p, i) => {
            const Icon = MODE_ICON[p.mode]
            return (
              <div key={i} className="pay-line">
                <div className="pay-row">
                  <Icon size={18} className="muted" />
                  <select value={p.mode} disabled={(locked && viaEdc(p)) || (p.mode === 'membership' && p.verified)} onChange={(e) => setRow(i, { mode: e.target.value })}>
                    {modeList.map((m) => (
                      <option key={m.id} value={m.id} disabled={(m.id === 'wallet' && walletDisabled) || (m.id === 'membership' && p.mode !== 'membership' && payments.some((x) => x.mode === 'membership'))}>{m.name}</option>
                    ))}
                  </select>
                  <div className="amount-input">
                    <span>₹</span>
                    <input
                      type="number"
                      min="0"
                      value={p.amount}
                      disabled={(viaEdc(p) && !!p.edc && !['FAILED', 'EXPIRED', 'CANCELLED'].includes(p.edc.status)) || (p.mode === 'membership' && p.verified)}
                      onChange={(e) => setRow(i, { amount: e.target.value })}
                      onFocus={(e) => e.target.select()}
                      onKeyDown={(e) => e.key === 'Enter' && complete()}
                    />
                  </div>
                  {payments.length > 1 && !(viaEdc(p) && p.edc && p.edc.status !== 'FAILED' && p.edc.status !== 'EXPIRED' && p.edc.status !== 'CANCELLED') && (
                    <button className="icon-btn" onClick={() => setPayments(payments.filter((_, idx) => idx !== i))}><X size={16} /></button>
                  )}
                </div>
                {viaEdc(p) && (
                  <PaytmEdcPay
                    cfg={cardSettings}
                    payment={p}
                    orderId={orderId}
                    onChange={(patch) => setRow(i, patch)}
                    onEnter={complete}
                  />
                )}
                {p.mode === 'membership' && (
                  <MembershipPay payment={p} customer={customer} free={membershipFree} otp={membershipOtp} onChange={(patch) => setRow(i, patch)} onEnter={complete} />
                )}
                {!viaEdc(p) && needsRef(p.mode) && (
                  <input
                    className="ref-input"
                    autoFocus={payments.length === 1}
                    placeholder={p.mode === 'card' ? 'Approval code / last 4 digits from card slip' : 'UPI transaction ID (optional)'}
                    value={p.ref || ''}
                    maxLength={24}
                    onChange={(e) => setRow(i, { ref: e.target.value })}
                    onKeyDown={(e) => e.key === 'Enter' && complete()}
                  />
                )}
              </div>
            )
          })}
          {payments.length < modeList.length && (
            <button className="btn ghost sm" onClick={addSplit}><Plus size={14} /> Split payment</button>
          )}
        </div>

        <div className="pay-status">
          {balance > 0 && <div className="status warn"><span>Balance due</span><b>{inr(balance)}</b></div>}
          {change > 0 && <div className="status ok"><span>Return change</span><b>{inr(change)}</b></div>}
          {balance === 0 && <div className="status ok"><span>Fully paid</span><b>{inr(paid)}</b></div>}
          {!walletOk && <div className="field-error">Wallet amount exceeds available balance of {inr(customer?.wallet || 0)}</div>}
          {overpaidNonCash && <div className="field-error">Card/UPI/Wallet/Membership amount cannot exceed the bill amount</div>}
          {cardRefMissing && <div className="field-error">Enter the approval code from the card machine slip</div>}
          {edcPending && !edcRunning && <div className="field-error">Send the card/UPI amount to the Paytm machine and wait for approval</div>}
          {membershipPending && <div className="field-error">{membershipOtp ? 'Membership card: choose the card and verify the OTP the customer receives' : 'Membership card: choose a card with enough balance'}</div>}
        </div>

        {saveError && <div className="error">{saveError}</div>}

        <button className="btn primary block xl" disabled={!canComplete || saving} onClick={complete}>
          {saving ? 'Saving…' : 'Complete bill'} <kbd className="kbd-light">Enter</kbd>
        </button>
      </div>
    </div>
  )
}
