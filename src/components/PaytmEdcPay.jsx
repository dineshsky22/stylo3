import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Keyboard, Loader2, RotateCcw, Send, XCircle } from 'lucide-react'
import { FINAL_STATES, STATUS_TEXT, paytmApi } from '@/devices/paytmEdc'
import { inr } from '@/lib/billing'

const POLL_MS = 2000
const TIMEOUT_MS = 3 * 60 * 1000
const now = () => Date.now()
const elapsed = (since) => now() - since

// Sends one payment row's amount to the Paytm machine and tracks it until approved or failed.
// payment.edc holds the result: { status, requestId, approvalCode, rrn, cardLast4, payMode }
export default function PaytmEdcPay({ cfg, payment, orderId, onChange, onEnter }) {
  const [busy, setBusy] = useState(false)
  const [manual, setManual] = useState(false)
  const timer = useRef(null)
  const started = useRef(0)
  const edc = payment.edc
  const status = edc?.status
  const amount = Number(payment.amount) || 0

  const stop = () => clearTimeout(timer.current)
  useEffect(() => stop, [])

  const poll = async (requestId) => {
    try {
      const res = await paytmApi(cfg).status(requestId)
      const timedOut = !FINAL_STATES.includes(res.status) && elapsed(started.current) > TIMEOUT_MS
      const next = timedOut ? { status: 'EXPIRED' } : res
      onChange({ edc: { ...next, requestId }, ...(next.status === 'COMPLETED' ? { ref: next.approvalCode } : {}) })
      if (!FINAL_STATES.includes(next.status)) timer.current = setTimeout(() => poll(requestId), POLL_MS)
    } catch {
      // Network hiccup: keep trying until the timeout
      if (elapsed(started.current) < TIMEOUT_MS) timer.current = setTimeout(() => poll(requestId), POLL_MS)
      else onChange({ edc: { status: 'EXPIRED', requestId } })
    }
  }

  const send = async () => {
    setBusy(true)
    setManual(false)
    onChange({ edc: { status: 'SENDING' }, ref: '' })
    try {
      const { requestId } = await paytmApi(cfg).sale({ orderId: `${orderId}-${payment.mode}`, amount, mode: payment.mode })
      started.current = now()
      onChange({ edc: { status: 'IN_QUEUE', requestId } })
      timer.current = setTimeout(() => poll(requestId), 1000)
    } catch (e) {
      onChange({ edc: { status: 'FAILED', message: e.message } })
    } finally {
      setBusy(false)
    }
  }

  const cancel = async () => {
    stop()
    try {
      await paytmApi(cfg).cancel(edc.requestId)
    } catch {
      // the request expires on Paytm's side anyway
    }
    onChange({ edc: { status: 'CANCELLED', requestId: edc.requestId } })
  }

  if (manual) {
    return (
      <div className="edc-box">
        <input
          className="ref-input"
          autoFocus
          placeholder="Approval code from the Paytm slip"
          value={payment.ref || ''}
          maxLength={24}
          onChange={(e) => onChange({ ref: e.target.value })}
          onKeyDown={(e) => e.key === 'Enter' && onEnter()}
        />
        <button className="link-btn" onClick={() => { onChange({ ref: '' }); setManual(false) }}>
          Back to Paytm machine
        </button>
      </div>
    )
  }

  if (!status || status === 'CANCELLED' || status === 'EXPIRED' || status === 'FAILED') {
    return (
      <div className="edc-box">
        {status && (
          <div className="edc-status bad">
            <XCircle size={16} /> {STATUS_TEXT[status]}{edc.message ? ` - ${edc.message}` : ''}
          </div>
        )}
        <div className="edc-actions">
          <button className="btn dark grow" disabled={busy || amount <= 0} onClick={send}>
            {status ? <RotateCcw size={16} /> : <Send size={16} />} {status ? 'Try again' : `Send ${inr(amount)} to Paytm machine`}
          </button>
          <button className="link-btn" onClick={() => setManual(true)} title="Machine offline? Take payment on the machine and type the approval code">
            <Keyboard size={14} /> Enter code manually
          </button>
        </div>
      </div>
    )
  }

  if (status === 'COMPLETED') {
    return (
      <div className="edc-status ok">
        <CheckCircle2 size={16} />
        <span>
          {STATUS_TEXT.COMPLETED} · Appr {edc.approvalCode}
          {edc.cardLast4 ? ` · Card **${edc.cardLast4}` : ''}
          {edc.payMode ? ` · ${edc.payMode}` : ''}
        </span>
      </div>
    )
  }

  return (
    <div className="edc-status wait">
      <Loader2 size={16} className="spin" />
      <span className="grow">{STATUS_TEXT[status] || status}</span>
      {edc.requestId && (
        <button className="link-btn" onClick={cancel}>Cancel</button>
      )}
    </div>
  )
}
