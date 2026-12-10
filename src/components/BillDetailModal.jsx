import { useEffect, useState } from 'react'
import { AlertTriangle, Ban, History, Loader2, Pencil, Printer, X } from 'lucide-react'
import { ReceiptPaper } from '@/components/Receipt'
import WhatsAppSend from '@/components/WhatsAppSend'
import { PAYMENT_MODES } from '@/lib/constants'
import { inr } from '@/lib/billing'
import { api } from '@/lib/client-api'

const when = (d) => new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const modeName = (id) => PAYMENT_MODES.find((m) => m.id === id)?.name || id

// What has to go back to the customer when a bill is cancelled
function refundNote(bill) {
  const back = {}
  for (const p of bill.payments) if (p.mode !== 'wallet') back[p.mode] = (back[p.mode] || 0) + p.amount
  if (back.cash) back.cash -= bill.change || 0
  const wallet = bill.payments.filter((p) => p.mode === 'wallet').reduce((s, p) => s + p.amount, 0)
  const cards = bill.payments.filter((p) => p.mode === 'membership')
  delete back.membership
  const give = Object.entries(back).filter(([, a]) => a > 0).map(([m, a]) => `${inr(a)} by ${modeName(m)}`)
  return { give, wallet, cards }
}

function HistoryEntry({ h }) {
  return (
    <li>
      <div>
        <b>{h.action === 'cancelled' ? 'Cancelled' : 'Edited'}</b> by {h.by} · {when(h.at)}
      </div>
      {h.reason && <div className="hint">Reason: {h.reason}</div>}
      {h.before && (
        <div className="hint">
          Before: {inr(h.before.total)}{h.before.discount > 0 ? ` (discount ${inr(h.before.discount)})` : ''} · {h.before.customer} · {h.before.items.join(', ')}
        </div>
      )}
      {h.after && (
        <div className="hint">
          After: {inr(h.after.total)}{h.after.discount > 0 ? ` (discount ${inr(h.after.discount)})` : ''} · {h.after.customer} · {h.after.items.join(', ')}
        </div>
      )}
    </li>
  )
}

// Admin: look at a saved bill, reprint it, edit it or cancel it. Manager (canChange false): look and reprint only.
export default function BillDetailModal({ billNo, business, devices, canChange = true, onEdit, onChanged, onClose }) {
  const [bill, setBill] = useState(null)
  const [error, setError] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    let off = false
    api(`/api/bills/${encodeURIComponent(billNo)}`)
      .then((d) => !off && setBill({ ...d.bill, business }))
      .catch((e) => !off && setError(e.message))
    return () => {
      off = true
    }
  }, [billNo, business])

  const print = async () => {
    setMsg('')
    if (!devices) return window.print()
    const res = await devices.printBill(bill)
    if (!res.ok) setMsg(`Receipt not printed: ${res.message}`)
  }

  const cancel = async () => {
    setBusy(true)
    setError('')
    try {
      const d = await api(`/api/bills/${encodeURIComponent(billNo)}/cancel`, { method: 'POST', body: { reason } })
      setBill({ ...d.bill, business })
      setCancelling(false)
      onChanged?.()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const locked = bill && (bill.cancelled || bill.hasReturns)
  const refund = bill && refundNote(bill)

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal bill-detail" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h2>Bill {billNo}</h2>
            {bill && <div className="hint">{when(bill.date)} · {bill.store}</div>}
          </div>
          <button className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        {!bill && !error && (
          <div className="bill-detail-loading"><Loader2 className="spin" size={24} /></div>
        )}
        {!bill && error && <div className="error">{error}</div>}

        {bill && (
          <div className="bill-detail-body">
            <ReceiptPaper bill={bill} paper={devices?.settings.printer.paperWidth || 80} />

            <div className="bill-side">
              {bill.cancelled ? (
                <div className="bill-status cancelled">
                  <Ban size={16} />
                  <div>
                    <b>Cancelled</b> by {bill.cancelled.by} · {when(bill.cancelled.at)}
                    <div>Reason: {bill.cancelled.reason}</div>
                  </div>
                </div>
              ) : bill.edited ? (
                <div className="bill-status edited">
                  <Pencil size={16} />
                  <div><b>Edited</b> by {bill.edited.by} · {when(bill.edited.at)}</div>
                </div>
              ) : null}

              <dl className="bill-facts">
                <dt>Total</dt>
                <dd><b>{inr(bill.totals.grandTotal)}</b></dd>
                <dt>Customer</dt>
                <dd>{bill.customer ? `${bill.customer.name} · ${bill.customer.phone}` : 'Walk-in'} ({bill.gender === 'female' ? 'Female' : 'Male'})</dd>
                <dt>Billed by</dt>
                <dd>{bill.cashier?.name || '-'}</dd>
                <dt>Paid by</dt>
                <dd>{bill.payments.map((p) => `${modeName(p.mode)} ${inr(p.amount)}`).join(' + ')}</dd>
              </dl>

              {bill.hasReturns && !bill.cancelled && (
                <div className="hint warn-line"><AlertTriangle size={14} /> Products on this bill were returned, so it cannot be edited or cancelled.</div>
              )}

              {msg && <div className="error">{msg}</div>}
              {error && <div className="error">{error}</div>}

              {cancelling ? (
                <div className="cancel-box">
                  <b>Cancel bill {bill.billNo}?</b>
                  <ul>
                    {refund.give.length > 0 && <li>Give back to the customer: {refund.give.join(' + ')}</li>}
                    {refund.wallet > 0 && <li>{inr(refund.wallet)} goes back to the customer&apos;s wallet</li>}
                    {refund.cards.map((p, i) => <li key={i}>{inr(p.amount)} goes back to membership card {p.ref}</li>)}
                    {bill.totals.rows.some((r) => r.type === 'product') && <li>Products go back into stock</li>}
                    <li>The bill number stays, marked cancelled. It is left out of sales reports.</li>
                  </ul>
                  <label>
                    <div className="field-label">Reason *</div>
                    <textarea className="text-input" rows={2} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Billed twice by mistake" />
                  </label>
                  <div className="form-actions">
                    <button className="btn outline" onClick={() => setCancelling(false)} disabled={busy}>Keep bill</button>
                    <button className="btn danger grow" onClick={cancel} disabled={busy || !reason.trim()}>
                      <Ban size={16} /> {busy ? 'Cancelling…' : 'Cancel bill'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bill-actions">
                  {!bill.cancelled && (
                    <button className="btn outline" onClick={print}><Printer size={16} /> Print again</button>
                  )}
                  {!locked && canChange && (
                    <>
                      <button className="btn primary" onClick={() => onEdit(bill)}><Pencil size={16} /> Edit bill</button>
                      <button className="btn outline danger-text" onClick={() => setCancelling(true)}><Ban size={16} /> Cancel bill</button>
                    </>
                  )}
                </div>
              )}

              <WhatsAppSend key={bill.billNo} bill={bill} />

              {bill.history.length > 0 && (
                <div className="bill-history">
                  <h4><History size={14} /> History</h4>
                  <ul>
                    {[...bill.history].reverse().map((h, i) => <HistoryEntry key={i} h={h} />)}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
