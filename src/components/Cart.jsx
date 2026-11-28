import { Minus, Plus, ReceiptText, Trash2, UserRound } from 'lucide-react'
import { inr, priceLabel } from '@/lib/billing'
import CategoryIcon from './CategoryIcon'

export default function Cart({ rows, stock, staff, onUpdate, onRemove }) {
  if (rows.length === 0) {
    return (
      <div className="cart-empty">
        <div className="empty-icon"><ReceiptText size={28} /></div>
        <div className="empty-title">Bill is empty</div>
        <div className="hint">Tap a service or product, or scan a barcode to start.</div>
      </div>
    )
  }

  const setQty = (l, value) => {
    const max = stock[l.id] ?? 0
    const n = Math.floor(Number(value))
    onUpdate(l.key, { qty: Math.min(max, Math.max(1, Number.isFinite(n) ? n : 1)) })
  }

  return (
    <div className="cart">
      {rows.map((l) => {
        const max = stock[l.id] ?? 0
        return (
          <div key={l.key} className="line">
            <CategoryIcon category={l.category} size={32} />
            <div className="line-body">
              <div className="line-top">
                <div className="line-name">{l.name}</div>
                <div className="line-total">{inr(l.final)}</div>
              </div>
              {l.priceMax ? (
                <label className="range-price">
                  <span>Amount ₹</span>
                  <input
                    type="number"
                    min={l.priceMin}
                    max={l.priceMax}
                    value={l.priceInput ?? l.price}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const n = Number(e.target.value)
                      onUpdate(l.key, { priceInput: e.target.value, ...(n >= l.priceMin && n <= l.priceMax ? { price: n } : {}) })
                    }}
                    onBlur={() => {
                      const n = Math.min(l.priceMax, Math.max(l.priceMin, Number(l.priceInput ?? l.price) || l.priceMin))
                      onUpdate(l.key, { price: n, priceInput: undefined })
                    }}
                  />
                  <span className="hint">{priceLabel({ price: l.priceMin, priceMax: l.priceMax })}</span>
                </label>
              ) : null}
              <div className="line-sub">
                {inr(l.price)}
                {l.mrp > l.price && <span className="mrp">{inr(l.mrp)}</span>}
                {l.qty > 1 && <span> × {l.qty}</span>}
              </div>

              <div className="line-controls">
                {l.type === 'service' ? (
                  <label className={'stylist' + (l.staffId ? '' : ' missing')} title="Every service needs a stylist">
                    <UserRound size={14} />
                    <select value={l.staffId || ''} onChange={(e) => onUpdate(l.key, { staffId: e.target.value })}>
                      <option value="" disabled>{staff.length ? 'Select stylist *' : 'No stylists - add in Settings'}</option>
                      {staff.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <div className="stepper">
                    <button onClick={() => setQty(l, l.qty - 1)} disabled={l.qty <= 1}><Minus size={14} /></button>
                    <input
                      type="number"
                      min="1"
                      max={max}
                      value={l.qty}
                      onChange={(e) => setQty(l, e.target.value)}
                      onFocus={(e) => e.target.select()}
                    />
                    <button onClick={() => setQty(l, l.qty + 1)} disabled={l.qty >= max}><Plus size={14} /></button>
                  </div>
                )}

                <button className="icon-btn danger-hover" title="Remove" onClick={() => onRemove(l.key)}>
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
