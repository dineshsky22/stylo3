import { useEffect, useState } from 'react'
import { Ban, Download, History, Loader2, ReceiptText, RotateCcw } from 'lucide-react'
import { inr } from '@/lib/billing'
import { PAYMENT_MODES } from '@/lib/constants'
import { api } from '@/lib/client-api'
import { WhatsAppPhoto, download, screenPhoto } from '@/components/WhatsAppSend'

const day = (d) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
const when = (d) => new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const modeName = (id) => PAYMENT_MODES.find((m) => m.id === id)?.name || id

export const STATUS_LABEL = { active: 'Active', used: 'Fully used', expired: 'Expired', cancelled: 'Cancelled' }

// Link the QR code opens: the card's page in this app (staff sign in to see it)
export const cardLink = (cardNo) => `${window.location.origin}/m/${encodeURIComponent(cardNo)}`

// The card itself, as sent on WhatsApp or printed. id="membership-card" is what the photo is made from.
export function MembershipCardView({ card, business }) {
  const [qr, setQr] = useState('')
  useEffect(() => {
    let off = false
    import('qrcode')
      .then((QR) => QR.toDataURL(cardLink(card.cardNo), { margin: 1, width: 260, errorCorrectionLevel: 'M', color: { dark: '#14110d', light: '#ffffff' } }))
      .then((url) => !off && setQr(url))
      .catch(() => {})
    return () => {
      off = true
    }
  }, [card.cardNo])

  return (
    <div className={'mcard' + (card.status !== 'active' ? ' dim' : '')} id="membership-card">
      <div className="mcard-top">
        <div className="mcard-brand">
          <span className="mcard-word">{business?.name || 'STYLO 3'}</span>
          <span className="mcard-tag">{business?.tagline || 'Unisex Salon'}</span>
        </div>
        <span className="mcard-kind">MEMBERSHIP</span>
      </div>
      <div className="mcard-mid">
        <div className="mcard-info">
          <div className="mcard-value">{inr(card.value).replace('.00', '')}</div>
          <div className="mcard-label">Card value</div>
          <div className="mcard-no">{card.cardNo}</div>
          <div className="mcard-name">{card.customer?.name}</div>
        </div>
        <div className="mcard-qr">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr ? <img src={qr} alt={`QR code for card ${card.cardNo}`} /> : <Loader2 className="spin" size={20} />}
        </div>
      </div>
      <div className="mcard-foot">
        <span>Since {day(card.createdAt)}</span>
        <span>{card.validUntil ? `Valid till ${day(card.validUntil)}` : 'No expiry'}</span>
      </div>
    </div>
  )
}

// Balance, how much is used, and every bill the card paid
export function MembershipDetail({ card, business, admin, onChanged }) {
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const saveImage = async () => {
    setError('')
    try {
      download(await screenPhoto('membership-card'), `${card.cardNo}.png`)
    } catch (e) {
      setError(e.message)
    }
  }

  const cancel = async () => {
    setBusy(true)
    setError('')
    try {
      const d = await api(`/api/memberships/${encodeURIComponent(card.cardNo)}/cancel`, { method: 'POST', body: { reason } })
      setCancelling(false)
      onChanged?.(d.card)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const level = card.balancePct > 50 ? 'high' : card.balancePct > 20 ? 'mid' : 'low'

  return (
    <div className="mdetail">
      <div className="mdetail-left">
        <MembershipCardView card={card} business={business} />
        {card.status !== 'cancelled' && (
          <>
            <WhatsAppPhoto key={card.cardNo} nodeId="membership-card" fileName={`${card.cardNo}.png`} phone={card.customer?.phone} what="card" />
            <button className="btn outline block" onClick={saveImage}><Download size={16} /> Save card picture (to print)</button>
          </>
        )}
      </div>

      <div className="mdetail-right">
        <div className="mdetail-head">
          <div>
            <h3>{card.customer?.name}</h3>
            <div className="hint">{card.customer?.phone} · {card.cardNo}</div>
          </div>
          <span className={'mstatus ' + card.status}>{STATUS_LABEL[card.status]}</span>
        </div>

        <div className="mbalance">
          <div className="mbalance-row">
            <div>
              <div className="hint">Balance</div>
              <div className="mbalance-amount">{inr(card.balance)}</div>
            </div>
            <div className="mbalance-pct">
              <b>{card.balancePct}%</b>
              <span className="hint">left</span>
            </div>
          </div>
          <div className="mbar" title={`${card.usedPct}% used`}>
            <div className={'mbar-fill ' + level} style={{ width: `${card.balancePct}%` }} />
          </div>
          <div className="mstats">
            <div><span className="hint">Card value</span><b>{inr(card.value)}</b></div>
            <div><span className="hint">Used</span><b>{inr(card.used)} ({card.usedPct}%)</b></div>
            <div><span className="hint">Paid for card</span><b>{inr(card.price)}</b></div>
          </div>
        </div>

        <dl className="bill-facts">
          <dt>Sold</dt>
          <dd>{when(card.createdAt)} · {card.store}{card.soldBy ? ` · by ${card.soldBy}` : ''}</dd>
          <dt>Paid by</dt>
          <dd>{card.payments.map((p) => `${modeName(p.mode)} ${inr(p.amount)}`).join(' + ') || '-'}</dd>
          <dt>Valid</dt>
          <dd>{card.validUntil ? `Till ${day(card.validUntil)}` : 'No end date'}</dd>
        </dl>

        {card.cancelled && (
          <div className="bill-status cancelled">
            <Ban size={16} />
            <div>
              <b>Cancelled</b> by {card.cancelled.by} · {when(card.cancelled.at)}
              <div>Reason: {card.cancelled.reason}</div>
            </div>
          </div>
        )}

        {card.status === 'expired' && (
          <div className="bill-status cancelled">
            <Ban size={16} />
            <div>
              <b>Expired on {day(card.validUntil)}</b>
              <div>The card was closed automatically and cannot pay bills. Unused balance: {inr(card.balance)}.</div>
            </div>
          </div>
        )}

        {error && <div className="error">{error}</div>}

        {admin && card.status === 'active' && card.used === 0 && (
          cancelling ? (
            <div className="cancel-box">
              <b>Cancel card {card.cardNo}?</b>
              <ul>
                <li>Give back {inr(card.price)} to the customer.</li>
                <li>The card can no longer pay bills.</li>
              </ul>
              <label>
                <div className="field-label">Reason *</div>
                <textarea className="text-input" rows={2} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Sold to the wrong customer" />
              </label>
              <div className="form-actions">
                <button className="btn outline" onClick={() => setCancelling(false)} disabled={busy}>Keep card</button>
                <button className="btn danger grow" onClick={cancel} disabled={busy || !reason.trim()}><Ban size={16} /> {busy ? 'Cancelling…' : 'Cancel card'}</button>
              </div>
            </div>
          ) : (
            <button className="btn outline danger-text sm" onClick={() => setCancelling(true)}><Ban size={14} /> Cancel this card</button>
          )
        )}

        <div className="bill-history">
          <h4><History size={14} /> Usage</h4>
          {card.txns?.length ? (
            <table className="items-table mtxns">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Bill</th>
                  <th className="num">Amount</th>
                  <th className="num">Balance</th>
                </tr>
              </thead>
              <tbody>
                {card.txns.map((t, i) => (
                  <tr key={i}>
                    <td>{when(t.at)}<div className="hint">{t.by}</div></td>
                    <td>
                      {t.kind === 'spent' ? <ReceiptText size={13} /> : <RotateCcw size={13} />} {t.billNo || '-'}
                      {t.note && <div className="hint">{t.note}</div>}
                    </td>
                    <td className={'num ' + (t.kind === 'spent' ? 'minus' : 'plus')}>{t.kind === 'spent' ? '−' : '+'}{inr(t.amount)}</td>
                    <td className="num">{inr(t.balanceAfter)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="hint">Not used yet</div>
          )}
        </div>
      </div>
    </div>
  )
}
