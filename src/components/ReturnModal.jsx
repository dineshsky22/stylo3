import { useEffect, useState } from 'react'
import { CheckCircle2, X } from 'lucide-react'
import { PAYMENT_MODES } from '@/lib/constants'
import { inr, r2 } from '@/lib/billing'
import { api } from '@/lib/client-api'

export default function ReturnModal({ storeId, store, onDone, onClose }) {
  const [billNo, setBillNo] = useState('')
  const [bill, setBill] = useState(null)
  const [qtys, setQtys] = useState({})
  const [mode, setMode] = useState('cash')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)

  const [recent, setRecent] = useState([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api(`/api/bills?storeId=${storeId}`)
      .then((d) => setRecent(d.bills))
      .catch((e) => setError(e.message))
  }, [storeId])

  const openBill = async (no) => {
    setError('')
    if (!no.trim()) return setError('Enter a bill number')
    let found
    try {
      found = (await api(`/api/bills/${encodeURIComponent(no.trim())}`)).bill
    } catch (e) {
      return setError(e.message)
    }
    if (found.storeId !== storeId) return setError(`This bill belongs to ${found.store}. Switch store to return it.`)
    if (!found.totals.rows.some((r) => r.type === 'product')) return setError('This bill has no retail products to return')
    setBill(found)
    setQtys({})
    setMode(found.customer ? 'wallet' : 'cash')
  }

  const rows = bill
    ? bill.totals.rows
        .filter((r) => r.type === 'product')
        .map((r) => {
          const returned = bill.returned?.[r.key] || 0
          return { ...r, returned, remaining: r.qty - returned, unitRefund: r.final / r.qty }
        })
    : []

  const items = rows
    .filter((r) => (qtys[r.key] || 0) > 0)
    .map((r) => ({ key: r.key, id: r.id, name: r.name, qty: qtys[r.key], amount: r2(r.unitRefund * qtys[r.key]) }))
  const total = r2(items.reduce((s, i) => s + i.amount, 0))

  const submit = async () => {
    if (!items.length) return setError('Select at least one item to return')
    setBusy(true)
    setError('')
    try {
      const res = await api('/api/returns', {
        method: 'POST',
        body: { storeId, billId: bill.id, lines: items.map((i) => ({ lineId: i.key, qty: i.qty })), mode, reason },
      })
      setDone(res)
      onDone()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <div className="overlay">
        <div className="modal">
          <div className="success-hero">
            <CheckCircle2 size={44} />
            <h2>Return completed</h2>
          </div>
          <div className="pay-summary">
            <div><span>Credit note</span><b>{done.cnNo}</b></div>
            <div><span>Refund amount</span><b>{inr(done.total)}</b></div>
            <div><span>Refunded via</span><b>{PAYMENT_MODES.find((m) => m.id === done.mode)?.name}</b></div>
          </div>
          <div className="muted small">Returned items have been added back to {store} stock.</div>
          <button className="btn primary block" onClick={onClose}>Done</button>
        </div>
      </div>
    )
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Product return</h2>
          <button className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        {!bill ? (
          <>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault()
                openBill(billNo)
              }}
            >
              <input autoFocus placeholder="Enter bill number" value={billNo} onChange={(e) => setBillNo(e.target.value)} />
              <button className="btn primary" type="submit">Find bill</button>
            </form>
            {error && <div className="error">{error}</div>}
            <div className="muted small">Recent bills at {store}</div>
            {recent.length === 0 && <div className="muted small">No bills yet</div>}
            {recent.map((b) => (
              <button key={b.billNo} className="held-row" onClick={() => openBill(b.billNo)}>
                <div>
                  <b>{b.billNo}</b>
                  <div className="muted small">
                    {b.customer?.name || 'Walk-in'} · {new Date(b.date).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}
                  </div>
                </div>
                <span>{inr(b.totals.grandTotal)}</span>
              </button>
            ))}
          </>
        ) : (
          <>
            <div className="row-between">
              <div>
                <b>{bill.billNo}</b>
                <div className="muted small">
                  {bill.customer ? `${bill.customer.name} · ${bill.customer.phone}` : 'Walk-in'} ·{' '}
                  {new Date(bill.date).toLocaleDateString('en-IN')}
                </div>
              </div>
              <button className="btn link" onClick={() => setBill(null)}>Change bill</button>
            </div>

            <table className="return-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Sold</th>
                  <th>Returned</th>
                  <th>Return qty</th>
                  <th>Refund</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td>
                      {r.name}
                      <div className="muted small">{inr(r.unitRefund)} each (after discount)</div>
                    </td>
                    <td>{r.qty}</td>
                    <td>{r.returned}</td>
                    <td>
                      {r.remaining > 0 ? (
                        <input
                          type="number"
                          min="0"
                          max={r.remaining}
                          value={qtys[r.key] || ''}
                          placeholder="0"
                          onChange={(e) =>
                            setQtys({ ...qtys, [r.key]: Math.min(r.remaining, Math.max(0, Math.floor(Number(e.target.value)) || 0)) })
                          }
                        />
                      ) : (
                        <span className="muted small">Fully returned</span>
                      )}
                    </td>
                    <td>{inr(r.unitRefund * (qtys[r.key] || 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="row">
              <select value={mode} onChange={(e) => setMode(e.target.value)}>
                {PAYMENT_MODES.filter((m) => m.id !== 'membership').map((m) => (
                  <option key={m.id} value={m.id} disabled={m.id === 'wallet' && !bill.customer}>
                    Refund via {m.name}
                    {m.id === 'wallet' ? ' (store credit)' : ''}
                  </option>
                ))}
              </select>
              <input placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            <div className="muted small">For exchange, refund to Wallet and use it as payment on the new bill.</div>

            {error && <div className="error">{error}</div>}

            <button className="btn primary block lg" disabled={!items.length || busy} onClick={submit}>
              Refund {inr(total)}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
