import { useCallback, useEffect, useState } from 'react'
import { Building2, MapPin, Pencil, Plus, Save, UserRound, X } from 'lucide-react'
import { api } from '@/lib/client-api'

const TABS = [
  { id: 'business', label: 'Business', icon: Building2 },
  { id: 'stores', label: 'Stores', icon: MapPin },
  { id: 'staff', label: 'Stylists', icon: UserRound },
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

// ---------- Stylists ----------
function StaffTab({ stores }) {
  const [list, setList] = useState([])
  const [editing, setEditing] = useState(null)
  const [flash, flashNode] = useFlash()
  const load = useCallback(() => api('/api/staff').then((d) => setList(d.staff)).catch((e) => flash('error', e.message)), [flash])
  useEffect(() => {
    load()
  }, [load])

  const save = async () => {
    try {
      if (editing.id) await api(`/api/staff/${editing.id}`, { method: 'PATCH', body: editing })
      else await api('/api/staff', { method: 'POST', body: editing })
      flash('ok', `${editing.name} saved`)
      setEditing(null)
      load()
    } catch (e) {
      flash('error', e.message)
    }
  }
  const storeName = (id) => stores.find((s) => s.id === id)?.name || 'All stores'

  return (
    <div className="settings-form">
      {flashNode}
      {editing ? (
        <div className="settings-card">
          <div className="form-grid">
            <label>
              <div className="field-label">Stylist name *</div>
              <input className="text-input" autoFocus value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            </label>
            <label>
              <div className="field-label">Works at</div>
              <select className="text-input" value={editing.storeId || ''} onChange={(e) => setEditing({ ...editing, storeId: e.target.value || null })}>
                <option value="">All stores</option>
                {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          </div>
          <label className="toggle-row">
            <div className="toggle-label">Active (shown in the stylist list)</div>
            <input type="checkbox" className="switch" checked={editing.active !== false} onChange={(e) => setEditing({ ...editing, active: e.target.checked })} />
          </label>
          <div className="form-actions">
            <button className="btn outline" onClick={() => setEditing(null)}>Cancel</button>
            <button className="btn primary grow" onClick={save}><Save size={16} /> Save stylist</button>
          </div>
        </div>
      ) : (
        <button className="btn soft" onClick={() => setEditing({ name: '', storeId: null, active: true })}><Plus size={16} /> Add stylist</button>
      )}
      {list.length === 0 && !editing && <div className="hint">No stylists yet. Add the stylists so they can be picked on each service.</div>}
      <div className="settings-list">
        {list.map((s) => (
          <div key={s.id} className={'settings-item' + (s.active ? '' : ' inactive')}>
            <span className="user-avatar sm">{s.name[0]}</span>
            <div className="grow">
              <b>{s.name}</b>
              <div className="hint">{storeName(s.storeId)}{s.active ? '' : ' · Inactive'}</div>
            </div>
            <button className="btn ghost sm" onClick={() => setEditing(s)}><Pencil size={14} /> Edit</button>
          </div>
        ))}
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
        {tab === 'staff' && <StaffTab stores={stores} />}
      </div>
    </div>
  )
}
