import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Plus, Printer } from 'lucide-react'
import { PAYMENT_MODES } from '@/lib/constants'
import { inr } from '@/lib/billing'

const modeName = (id) => PAYMENT_MODES.find((m) => m.id === id)?.name || id
const num = (n) => (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export default function Receipt({ bill, devices, isNew = false, onClose, closeLabel = 'New bill' }) {
  const { totals } = bill
  const business = bill.business || {}
  const hasGst = totals.cgst + totals.sgst > 0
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
          <h2>Bill saved</h2>
          <div className="hint">{bill.billNo} · {inr(totals.grandTotal)}</div>
        </div>
        <div className="receipt" id="receipt" data-paper={paper}>
          <div className="center">
            {/* Plain img so the logo prints exactly as shown */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="r-logo" src="/stylo3-logo.png" alt={`${business.name} ${business.tagline}`} />
            {bill.storeAddress && <div className="small">{bill.storeAddress}</div>}
            {(bill.storePhone || business.phone) && <div className="small">Ph: {bill.storePhone || business.phone}</div>}
            {business.gstin && <div className="small">GSTIN: {business.gstin}</div>}
            <div className="r-doc">{business.gstin ? 'TAX INVOICE' : 'INVOICE'}</div>
          </div>
          <hr />
          <div className="r-row small">
            <span>Bill No: {bill.billNo}</span>
            <span>{new Date(bill.date).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}</span>
          </div>
          {bill.customer ? (
            <div className="small">
              <div>
                Customer: {bill.customer.name} · {bill.customer.phone}
              </div>
              {bill.customer.gstin && <div>Customer GSTIN: {bill.customer.gstin}</div>}
            </div>
          ) : (
            <div className="small">Customer: Walk-in</div>
          )}
          {bill.cashier && <div className="small">Billed by: {bill.cashier.name}</div>}
          <hr />
          <div className="r-cols r-head small">
            <span>Item</span>
            <span>Qty</span>
            <span>Rate</span>
            <span>Amount</span>
          </div>
          <hr />
          {totals.rows.map((r) => (
            <div key={r.key} className="r-item">
              <div>{r.name}</div>
              <div className="r-cols small">
                <span>{[r.hsn && `HSN ${r.hsn}`, r.gst > 0 && `GST ${r.gst}%`].filter(Boolean).join(' · ')}</span>
                <span>{r.qty}</span>
                <span>{num(r.price)}</span>
                <span>{num(r.final)}</span>
              </div>
              {(r.staffId || r.discount > 0) && (
                <div className="small muted">
                  {r.staffId && `Stylist: ${r.staffName}`}
                  {r.staffId && r.discount > 0 && ' · '}
                  {r.discount > 0 && `${r.discount}% off`}
                </div>
              )}
            </div>
          ))}
          <hr />
          <div className="r-row small"><span>Gross amount</span><span>{num(totals.gross)}</span></div>
          {totals.discount > 0 && <div className="r-row small"><span>Discount</span><span>-{num(totals.discount)}</span></div>}
          {totals.roundOff !== 0 && <div className="r-row small"><span>Round off</span><span>{num(totals.roundOff)}</span></div>}
          <div className="r-row r-total"><span>NET AMOUNT</span><span>{inr(totals.grandTotal)}</span></div>
          <div className="small">Items: {totals.itemCount}</div>
          <hr />

          {hasGst && (
          <>
          <div className="small center">GST Summary</div>
          <div className="r-gst small r-head">
            <span>GST%</span>
            <span>Taxable</span>
            <span>CGST</span>
            <span>SGST</span>
          </div>
          {totals.gstSummary.map((g) => (
            <div key={g.rate} className="r-gst small">
              <span>{g.rate}%</span>
              <span>{num(g.taxable)}</span>
              <span>{num(g.cgst)}</span>
              <span>{num(g.sgst)}</span>
            </div>
          ))}
          <div className="r-gst small r-head">
            <span>Total</span>
            <span>{num(totals.taxable)}</span>
            <span>{num(totals.cgst)}</span>
            <span>{num(totals.sgst)}</span>
          </div>
          </>
          )}
          <hr />

          {bill.payments.map((p, i) => (
            <div key={i} className="r-row small"><span>Paid by {modeName(p.mode)}{p.edc ? ` (Paytm Appr ${p.ref}${p.edc.cardLast4 ? ` **${p.edc.cardLast4}` : ''})` : p.ref ? ` (${p.ref})` : ''}</span><span>{num(p.amount)}</span></div>
          ))}
          {bill.change > 0 && <div className="r-row small"><span>Change returned</span><span>{num(bill.change)}</span></div>}
          {totals.savings > 0 && (
            <>
              <hr />
              <div className="center r-save">You saved {inr(totals.savings)} on this bill</div>
            </>
          )}
          <hr />
          {business.receiptFooter && <div className="center small r-footer">{business.receiptFooter}</div>}
        </div>

        {printMsg && (
          <div className="error no-print"><AlertTriangle size={14} /> {printMsg}</div>
        )}
        <div className="receipt-actions no-print">
          <button className="btn outline lg grow" onClick={print}><Printer size={18} /> {isNew && devices?.settings.printer.autoPrint ? 'Print again' : 'Print'}</button>
          <button className="btn primary lg grow" autoFocus onClick={onClose}><Plus size={18} /> {closeLabel}</button>
        </div>
      </div>
    </div>
  )
}
