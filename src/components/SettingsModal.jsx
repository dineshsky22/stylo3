import { useCallback, useState } from 'react'
import { Building2, MapPin, Save, X } from 'lucide-react'
import { api } from '@/lib/client-api'
import { cardValue, extraPct } from '@/lib/membership'

const TABS = [
  { id: 'business', label: 'Business', icon: Building2 },
  { id: 'stores', label: 'Stores', icon: MapPin },
]

function useFlash() {
  const [msg, setMsg] = useState(null)
  const show = useCallback((type, text) => {
    setMsg({ type, text })
    if (type === 'ok') setTimeout(() => setMsg(null), 2500)
  }, [])
  const node = msg && <div className={msg.type === 'ok' ? 'status ok' : 'error'}>{msg.text}</div>
  return [show, node]
}

// Membership plan: the extra % works out the card value (₹5,000 + 30% = ₹6,500)
function PlanFields({ plan = {}, onChange }) {
  // Extra % and card value follow each other: change one and the other is worked out
  const [pct, setPct] = useState(() => String(extraPct(plan.price, plan.value)))
  const setPrice = (price) => onChange({ ...plan, price, value: pct === '' ? plan.value : cardValue(price || 0, pct) })
  const setExtra = (v) => {
    setPct(v)
    if (v !== '') onChange({ ...plan, value: cardValue(plan.price || 0, v) })
  }
  const setValue = (value) => {
    if (value !== '') setPct(String(extraPct(plan.price, value)))
    onChange({ ...plan, value })
  }
  return (
    <div className="form-grid four">
      <label>
        <div className="field-label">Customer pays (₹)</div>
        <input className="text-input" type="number" min="1" value={plan.price ?? ''} onChange={(e) => setPrice(e.target.value)} />
      </label>
      <label>
        <div className="field-label">Extra (%)</div>
        <input className="text-input" type="number" min="0" max="200" step="any" value={pct} onChange={(e) => setExtra(e.target.value)} />
      </label>
      <label>
        <div className="field-label">Card value to use (₹)</div>
        <input className="text-input value-input" type="number" min="1" step="any" value={plan.value ?? ''} onChange={(e) => setValue(e.target.value)} />
      </label>
      <label>
        <div className="field-label">Default validity (months)</div>
        <input className="text-input" type="number" min="0" max="120" value={plan.months ?? 0} onChange={(e) => onChange({ ...plan, months: e.target.value })} />
      </label>
    </div>
  )
}

// ---------- Business ----------
function BusinessTab({ business, onSaved }) {
  const [form, setForm] = useState(business)
  const [busy, setBusy] = useState(false)
  const [flash, flashNode] = useFlash()
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const save = async () => {
    setBusy(true)
    try {
      const { business: b } = await api('/api/settings', { method: 'PATCH', body: form })
      onSaved(b)
      flash('ok', 'Business details saved')
    } catch (e) {
      flash('error', e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="settings-form">
      {flashNode}
      <div className="form-grid">
        <label>
          <div className="field-label">Business name *</div>
          <input className="text-input" value={form.name} onChange={set('name')} />
        </label>
        <label>
          <div className="field-label">Tagline</div>
          <input className="text-input" value={form.tagline} onChange={set('tagline')} placeholder="e.g. Unisex Salon" />
        </label>
        <label>
          <div className="field-label">GSTIN</div>
          <input className="text-input" value={form.gstin} maxLength={15} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} placeholder="Leave empty if not registered" />
        </label>
        <label>
          <div className="field-label">Phone (printed on bills)</div>
          <input className="text-input" value={form.phone} onChange={set('phone')} />
        </label>
        <label className="span-2">
          <div className="field-label">Bill footer message</div>
          <textarea className="text-input" rows={3} value={form.receiptFooter} onChange={set('receiptFooter')} placeholder="e.g. Thank you! Visit again." />
        </label>
      </div>
      <div className="hint">Bills show &quot;TAX INVOICE&quot; with the GSTIN when a GSTIN is entered, otherwise &quot;INVOICE&quot;.</div>

      <h4 className="settings-sub">Membership card</h4>
      <PlanFields plan={form.membership} onChange={(membership) => setForm({ ...form, membership })} />
      <div className="hint">These are the defaults when selling a card. Cards already sold keep their value and expiry date.</div>
      <button className="btn primary lg" disabled={busy} onClick={save}><Save size={16} /> Save</button>
    </div>
  )
}

// ---------- Stores ----------
function StoreRow({ store, onSaved }) {
  const [form, setForm] = useState(store)
  const [busy, setBusy] = useState(false)
  const [flash, flashNode] = useFlash()
  const dirty = form.name !== store.name || form.address !== store.address || form.phone !== store.phone

  const save = async () => {
    setBusy(true)
    try {
      const { store: s } = await api(`/api/stores/${store.id}`, { method: 'PATCH', body: form })
      onSaved(s)
      flash('ok', `${s.name} saved`)
    } catch (e) {
      flash('error', e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="settings-card">
      {flashNode}
      <div className="form-grid">
        <label>
          <div className="field-label">Store name *</div>
          <input className="text-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <label>
          <div className="field-label">Store phone</div>
          <input className="text-input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </label>
        <label className="span-2">
          <div className="field-label">Address (printed on bills)</div>
          <textarea className="text-input" rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        </label>
      </div>
      <div className="row-between">
        <span className="hint">Bill numbers start with {store.code}-</span>
        <button className="btn soft sm" disabled={!dirty || busy} onClick={save}><Save size={14} /> Save</button>
      </div>
    </div>
  )
}

export default function SettingsModal({ business, stores, onBusinessSaved, onStoreSaved, onClose }) {
  const [tab, setTab] = useState('business')
  return (
    <div className="overlay">
      <div className="modal wide settings-modal">
        <div className="modal-head">
          <div>
            <h2>Settings</h2>
            <div className="hint">Saved to the database and used by every counter</div>
          </div>
          <button className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="segmented full">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
        {tab === 'business' && <BusinessTab business={business} onSaved={onBusinessSaved} />}
        {tab === 'stores' && (
          <div className="settings-form">
            {stores.map((s) => <StoreRow key={s.id} store={s} onSaved={onStoreSaved} />)}
          </div>
        )}
      </div>
    </div>
  )
}
