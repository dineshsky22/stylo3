import { useEffect, useState } from 'react'
import { ArrowLeft, CreditCard, IdCard, Loader2, Plus, Search, X } from 'lucide-react'
import CustomerBox from '@/components/CustomerBox'
import PaymentModal from '@/components/PaymentModal'
import { MembershipDetail, STATUS_LABEL } from '@/components/MembershipCard'
import { MEMBERSHIP_SALE_MODES } from '@/lib/constants'
import { inr } from '@/lib/billing'
import { api } from '@/lib/client-api'
import { cardFromScan, cardValue, extraPct, isoDay } from '@/lib/membership'

const day = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })


// ---------- Check a card ----------
function CardRow({ c, onOpen }) {
  return (
    <button className="mrow" onClick={() => onOpen(c.cardNo)}>
      <IdCard size={18} />
      <div className="grow">
        <b>{c.customer?.name}</b> <span className="hint">· {c.customer?.phone}</span>
        <div className="hint">{c.cardNo} · {c.store}</div>
      </div>
      <div className="mrow-bal">
        <b>{inr(c.balance)}</b>
        <div className="mbar sm"><div className={'mbar-fill ' + (c.balancePct > 50 ? 'high' : c.balancePct > 20 ? 'mid' : 'low')} style={{ width: `${c.balancePct}%` }} /></div>
        <span className="hint">{c.balancePct}% left</span>
      </div>
      <span className={'mstatus ' + c.status}>{STATUS_LABEL[c.status]}</span>
    </button>
  )
}

function CheckTab({ business, admin, openCardNo, onOpenCard }) {
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [list, setList] = useState({ key: null, cards: [], error: '' })
  const [card, setCard] = useState({ no: null, data: null, error: '' })

  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300)
    return () => clearTimeout(t)
  }, [text])

  useEffect(() => {
    if (openCardNo) return
    let off = false
    api(`/api/memberships?${new URLSearchParams(q ? { q } : {})}`)
      .then((d) => !off && setList({ key: q, cards: d.cards, error: '' }))
      .catch((e) => !off && setList({ key: q, cards: [], error: e.message }))
    return () => {
      off = true
    }
  }, [q, openCardNo])

  useEffect(() => {
    if (!openCardNo) return
    let off = false
    api(`/api/memberships/${encodeURIComponent(openCardNo)}`)
      .then((d) => !off && setCard({ no: openCardNo, data: d.card, error: '' }))
      .catch((e) => !off && setCard({ no: openCardNo, data: null, error: e.message }))
    return () => {
      off = true
    }
  }, [openCardNo])

  if (openCardNo) {
    const loading = card.no !== openCardNo
    return (
      <div className="mcheck">
        <button className="btn ghost sm" onClick={() => onOpenCard(null)}><ArrowLeft size={14} /> All cards</button>
        {loading && <div className="bill-detail-loading"><Loader2 className="spin" size={24} /></div>}
        {!loading && card.error && <div className="error">{card.error}</div>}
        {!loading && card.data && (
          <MembershipDetail card={card.data} business={business} admin={admin} onChanged={(c) => setCard({ no: c.cardNo, data: c, error: '' })} />
        )}
      </div>
    )
  }

  const submit = (e) => {
    e.preventDefault()
    const no = cardFromScan(text)
    if (no) onOpenCard(no)
  }

  return (
    <div className="mcheck">
      <form className="access-search" onSubmit={submit}>
        <Search size={16} />
        <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Scan the QR, or type card number, mobile or name" />
      </form>
      {list.error && <div className="error">{list.error}</div>}
      <div className="mlist">
        {list.key === q && list.cards.length === 0 && <div className="no-data">{q ? 'No cards found' : 'No membership cards sold yet'}</div>}
        {list.cards.map((c) => <CardRow key={c.cardNo} c={c} onOpen={onOpenCard} />)}
      </div>
    </div>
  )
}

// ---------- Sell a card ----------
// The card is paid for in the same payment window as a bill (cash, card or UPI, split, change)
function SellTab({ storeId, business, customer: billCustomer, cardSettings, canChangePlan, onSold }) {
  const plan = business.membership || { price: 5000, value: 6500, months: 0 }
  const [customer, setCustomer] = useState(billCustomer || null)
  const [paying, setPaying] = useState(false)
  // Settings give the defaults; an admin or manager can change them for this card.
  // Extra % and card value follow each other: change one and the other is worked out.
  const [form, setForm] = useState(() => ({ price: String(plan.price), pct: String(extraPct(plan.price, plan.value)), value: String(plan.value) }))
  const setPrice = (price) => setForm((f) => ({ ...f, price, value: f.pct === '' ? f.value : String(cardValue(price || 0, f.pct)) }))
  const setPct = (pct) => setForm((f) => ({ ...f, pct, value: pct === '' ? f.value : String(cardValue(f.price || 0, pct)) }))
  const setValue = (value) => setForm((f) => ({ ...f, value, pct: value === '' ? f.pct : String(extraPct(f.price, value)) }))
  const [expiry, setExpiry] = useState(plan.months > 0 ? isoDay(plan.months) : '')
  const amount = Number(form.price) || 0
  const value = Number(form.value) || 0
  const today = isoDay(0)
  const problem = !customer
    ? 'Find or add the customer, then collect the payment.'
    : !(amount > 0)
      ? 'Enter the amount the customer pays.'
      : !(value >= amount)
        ? 'Card value must be at least what the customer pays.'
        : value > amount * 3
        ? 'Extra can be at most 200%.'
        : !expiry
          ? 'Choose the expiry date of the card.'
          : expiry < today
            ? 'Expiry date cannot be in the past.'
            : ''

  // Saves the card. Returns an error message for the payment window, or nothing on success.
  const sell = async (payments) => {
    try {
      const body = { storeId, customerId: customer.id, payments, validUntil: expiry, ...(canChangePlan ? { price: amount, value } : {}) }
      const { card } = await api('/api/memberships', { method: 'POST', body })
      setPaying(false)
      onSold(card)
    } catch (e) {
      return e.message
    }
  }

  return (
    <div className="msell">
      <div className="mplan">
        <div>
          <div className="hint">Customer pays</div>
          <b>{inr(amount)}</b>
        </div>
        <div className="mplan-arrow">→</div>
        <div>
          <div className="hint">Can use up to</div>
          <b>{inr(value)}</b>
        </div>
        <div>
          <div className="hint">Extra value</div>
          <b className="plus">{inr(value - amount)}</b>
        </div>
        <div>
          <div className="hint">Valid till</div>
          <b>{expiry ? day(expiry) : '—'}</b>
        </div>
      </div>

      <div className="msell-plan">
        <label>
          <div className="field-label">Customer pays (₹)</div>
          <input className="text-input" type="number" min="1" value={form.price} disabled={!canChangePlan} onChange={(e) => setPrice(e.target.value)} />
        </label>
        <label>
          <div className="field-label">Extra (%)</div>
          <input className="text-input" type="number" min="0" max="200" step="any" value={form.pct} disabled={!canChangePlan} onChange={(e) => setPct(e.target.value)} />
        </label>
        <label>
          <div className="field-label">Card value (₹)</div>
          <input className="text-input value-input" type="number" min="1" step="any" value={form.value} disabled={!canChangePlan} onChange={(e) => setValue(e.target.value)} />
        </label>
        <label>
          <div className="field-label">Expiry date *</div>
          <input className="text-input" type="date" min={today} value={expiry} onChange={(e) => setExpiry(e.target.value)} />
        </label>
      </div>
      {!canChangePlan && <div className="hint">Price, extra % and card value come from Settings. Only an admin or manager can change them.</div>}

      <div>
        <div className="field-label">Card holder (OTP goes to this mobile)</div>
        <CustomerBox customer={customer} onSelect={setCustomer} />
      </div>

      <button className="btn primary block xl" disabled={!!problem} onClick={() => setPaying(true)}>
        <CreditCard size={18} /> Pay {inr(amount)}
      </button>
      {problem && <div className="hint">{problem}</div>}
      <div className="hint">The card stops working after the expiry date.</div>

      {paying && (
        <PaymentModal
          title="Collect payment · Membership card"
          amount={amount}
          customer={customer}
          cardSettings={cardSettings}
          modes={MEMBERSHIP_SALE_MODES}
          onClose={() => setPaying(false)}
          onComplete={sell}
        />
      )}
    </div>
  )
}

// Membership cards: check a card (scan / number / mobile) and sell new cards
export default function MembershipModal({ storeId, business, admin, canChangePlan, customer, cardSettings, initialCardNo, onClose }) {
  // A card scanned while this window is open re-opens it (the parent changes its key)
  const [tab, setTab] = useState('check')
  const [openCardNo, setOpenCardNo] = useState(initialCardNo || null)

  useEffect(() => {
    // Escape closes the payment window first, when it is open
    const onKey = (e) => e.key === 'Escape' && !document.querySelector('.pay-modal') && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="overlay">
      <div className="modal wide membership-modal">
        <div className="modal-head">
          <div>
            <h2>Membership cards</h2>
            <div className="hint">Pay {inr(business.membership?.price || 0)}, use up to {inr(business.membership?.value || 0)}</div>
          </div>
          <button className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="segmented full">
          <button className={tab === 'check' ? 'active' : ''} onClick={() => setTab('check')}><Search size={14} /> Check card</button>
          <button className={tab === 'sell' ? 'active' : ''} onClick={() => setTab('sell')}><Plus size={14} /> Sell new card</button>
        </div>
        {tab === 'check' && <CheckTab business={business} admin={admin} openCardNo={openCardNo} onOpenCard={setOpenCardNo} />}
        {tab === 'sell' && (
          <SellTab
            storeId={storeId}
            business={business}
            customer={customer}
            cardSettings={cardSettings}
            canChangePlan={canChangePlan}
            onSold={(card) => {
              setOpenCardNo(card.cardNo)
              setTab('check')
            }}
          />
        )}
      </div>
    </div>
  )
}
