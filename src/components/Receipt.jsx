import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Plus, Printer } from 'lucide-react'
import { PAYMENT_MODES } from '@/lib/constants'
import { inr } from '@/lib/billing'
import WhatsAppSend from '@/components/WhatsAppSend'

const modeName = (id) => PAYMENT_MODES.find((m) => m.id === id)?.name || id
const num = (n) => (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// The printed bill itself. Also used to view old bills in Reports.
export function ReceiptPaper({ bill, paper = 80 }) {
  const { totals } = bill
  const business = bill.business || {}
  const hasGst = totals.cgst + totals.sgst > 0
  const phone = bill.storePhone || business.phone
  const date = new Date(bill.date)
  return (
    <div className={'receipt' + (bill.cancelled ? ' cancelled' : '')} id="receipt" data-paper={paper}>
      {bill.cancelled && <div className="r-void">CANCELLED</div>}

      <div className="r-header">
        {/* Plain img so the logo prints exactly as shown */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="r-logo" src="/stylo3-logo.png" alt={`${business.name} ${business.tagline}`} />
        <div className="r-branch">{[business.name || 'Stylo 3', bill.store].filter(Boolean).join(' ')}</div>
        {bill.storeAddress && <div className="r-address">{bill.storeAddress}</div>}
        {phone && <div className="r-contact">Ph: {phone}</div>}
        {business.gstin && <div className="r-contact">GSTIN: {business.gstin}</div>}
        <div className="r-doc">{business.gstin ? 'TAX INVOICE' : 'INVOICE'}</div>
      </div>

      <div className="r-info">
        <span>Bill No</span>
        <b>{bill.billNo}</b>
        <span>Date</span>
        <b>
          {date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })},{' '}
          {date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
        </b>
        <span>Customer</span>
        <b>{bill.customer ? bill.customer.name : 'Walk-in'}</b>
        {bill.customer?.phone && (
          <>
            <span>Mobile</span>
            <b>{bill.customer.phone}</b>
          </>
        )}
        {bill.customer?.gstin && (
          <>
            <span>GSTIN</span>
            <b>{bill.customer.gstin}</b>
          </>
        )}
        {bill.cashier && (
          <>
            <span>Billed by</span>
            <b>{bill.cashier.name}</b>
          </>
        )}
      </div>

      <div className="r-cols r-thead">
        <span>Item</span>
        <span>Qty</span>
        <span>Rate</span>
        <span>Amount</span>
      </div>
      {totals.rows.map((r) => (
        <div key={r.key} className="r-item">
          <div className="r-item-name">{r.name}</div>
          <div className="r-cols">
            <span className="r-meta">
              {[r.staffId && r.staffName && `Stylist: ${r.staffName}`, r.hsn && `HSN ${r.hsn}`, r.gst > 0 && `GST ${r.gst}%`, r.discount > 0 && `${r.discount}% off`]
                .filter(Boolean)
                .join(' · ')}
            </span>
            <span>{r.qty}</span>
            <span>{num(r.price)}</span>
            <span>{num(r.final)}</span>
          </div>
        </div>
      ))}

      <div className="r-sums">
        <div className="r-row"><span>Items</span><span>{totals.itemCount}</span></div>
        <div className="r-row"><span>Gross amount</span><span>{num(totals.gross)}</span></div>
        {totals.discount > 0 && <div className="r-row"><span>Discount</span><span>-{num(totals.discount)}</span></div>}
        {totals.roundOff !== 0 && <div className="r-row"><span>Round off</span><span>{num(totals.roundOff)}</span></div>}
      </div>
      <div className="r-row r-total"><span>NET AMOUNT</span><span>{inr(totals.grandTotal)}</span></div>

      {hasGst && (
        <div className="r-gst-block">
          <div className="r-section">GST summary</div>
          <div className="r-gst r-thead">
            <span>GST%</span>
            <span>Taxable</span>
            <span>CGST</span>
            <span>SGST</span>
          </div>
          {totals.gstSummary.map((g) => (
            <div key={g.rate} className="r-gst">
              <span>{g.rate}%</span>
              <span>{num(g.taxable)}</span>
              <span>{num(g.cgst)}</span>
              <span>{num(g.sgst)}</span>
            </div>
          ))}
          <div className="r-gst r-strong">
            <span>Total</span>
            <span>{num(totals.taxable)}</span>
            <span>{num(totals.cgst)}</span>
            <span>{num(totals.sgst)}</span>
          </div>
        </div>
      )}

      <div className="r-pay">
        {bill.payments.map((p, i) => (
          <div key={i} className="r-row">
            <span>Paid by {modeName(p.mode)}{p.edc ? ` (Paytm Appr ${p.ref}${p.edc.cardLast4 ? ` **${p.edc.cardLast4}` : ''})` : p.ref ? ` (${p.ref})` : ''}</span>
            <span>{num(p.amount)}</span>
          </div>
        ))}
        {bill.payments
          .filter((p) => p.mode === 'membership' && p.card)
          .map((p, i) => (
            <div key={`m${i}`} className="r-row"><span>Card {p.ref} balance</span><span>{num(p.card.balanceAfter)}</span></div>
          ))}
        {bill.change > 0 && <div className="r-row"><span>Change returned</span><span>{num(bill.change)}</span></div>}
      </div>

      {totals.savings > 0 && <div className="r-save">You saved {inr(totals.savings)} on this bill</div>}
      {business.receiptFooter && <div className="r-footer">{business.receiptFooter}</div>}
    </div>
  )
}

export default function Receipt({ bill, devices, isNew = false, onClose, closeLabel = 'New bill', title = 'Bill saved' }) {
  const { totals } = bill
  const [printMsg, setPrintMsg] = useState('')
  const paper = devices?.settings.printer.paperWidth || 80

  // New bill: open the cash drawer and auto print, once
  useEffect(() => {
    if (!isNew || !devices) return
    // Let the receipt render before the print dialog opens. handleSale runs only once per bill.
    const t = setTimeout(() => devices.handleSale(bill).then((err) => err && setPrintMsg(err)), 300)
    return () => clearTimeout(t)
  }, [bill, isNew, devices])

  const print = async () => {
    setPrintMsg('')
    if (!devices) return window.print()
    const res = await devices.printBill(bill)
    if (!res.ok) setPrintMsg(`Receipt not printed: ${res.message}`)
  }
  return (
    <div className="overlay">
      <div className="modal receipt-modal">
        <div className="success-hero no-print">
          <CheckCircle2 size={40} />
          <h2>{title}</h2>
          <div className="hint">{bill.billNo} · {inr(totals.grandTotal)}</div>
        </div>
        <ReceiptPaper bill={bill} paper={paper} />

        {printMsg && (
          <div className="error no-print"><AlertTriangle size={14} /> {printMsg}</div>
        )}
        <WhatsAppSend bill={bill} />
        <div className="receipt-actions no-print">
          <button className="btn outline lg grow" onClick={print}><Printer size={18} /> {isNew && devices?.settings.printer.autoPrint ? 'Print again' : 'Print'}</button>
          <button className="btn primary lg grow" autoFocus onClick={onClose}><Plus size={18} /> {closeLabel}</button>
        </div>
      </div>
    </div>
  )
}
