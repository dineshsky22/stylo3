import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pencil, Plus, RefreshCw, Save, Search, Trash2, UserCheck, UserX, Users, X } from 'lucide-react'
import { api } from '@/lib/client-api'

const day = (d) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

function StylistForm({ value, stores, onCancel, onSaved }) {
  const [form, setForm] = useState(value)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))

  const save = async (e) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const body = { name: form.name, storeId: form.storeId || null, active: form.active }
      if (form.id) await api(`/api/staff/${form.id}`, { method: 'PATCH', body })
      else await api('/api/staff', { method: 'POST', body })
      onSaved(form.id ? `${form.name.trim()} updated` : `${form.name.trim()} added`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="overlay" onClick={onCancel}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <div className="modal-head">
          <h2>{form.id ? `Edit ${value.name}` : 'New stylist'}</h2>
          <button type="button" className="icon-btn" onClick={onCancel}><X size={18} /></button>
        </div>
        <div className="form-grid">
          <label>
            <div className="field-label">Stylist name *</div>
            <input className="text-input" autoFocus value={form.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} />
          </label>
          <label>
            <div className="field-label">Works at</div>
            <select className="text-input" value={form.storeId || ''} onChange={(e) => set({ storeId: e.target.value || null })}>
              <option value="">All stores</option>
              {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        </div>
        <label className="toggle-row">
          <div>
            <div className="toggle-label">Working now</div>
            <div className="hint">Turn off for leave or a break: the name is not shown on billing until you turn it on again.</div>
          </div>
          <input type="checkbox" className="switch" checked={form.active} onChange={(e) => set({ active: e.target.checked })} />
        </label>
        {error && <div className="error">{error}</div>}
        <div className="form-actions">
          <button type="button" className="btn outline" onClick={onCancel}>Cancel</button>
          <button className="btn primary grow" disabled={busy || !form.name.trim()}><Save size={16} /> {form.id ? 'Save changes' : 'Add stylist'}</button>
        </div>
      </form>
    </div>
  )
}

// Admin page: every stylist, with add / edit / delete
export default function StaffManager({ stores }) {
  const [list, setList] = useState(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [storeId, setStoreId] = useState('')
  const [editing, setEditing] = useState(null)
  const [msg, setMsg] = useState(null)

  const flash = useCallback((type, text) => {
    setMsg({ type, text })
    if (type === 'ok') setTimeout(() => setMsg(null), 3000)
  }, [])

  const load = useCallback(() => api('/api/staff').then((d) => setList(d.staff)).catch((e) => flash('error', e.message)), [flash])

  useEffect(() => {
    load()
  }, [load])

  const inStore = useMemo(() => (list || []).filter((s) => !storeId || !s.storeId || s.storeId === storeId), [list, storeId])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return inStore.filter((s) => {
      if (filter === 'active' && !s.active) return false
      if (filter === 'off' && s.active) return false
      return !q || s.name.toLowerCase().includes(q)
    })
  }, [inStore, query, filter])

  const counts = useMemo(
    () => ({
      all: inStore.length,
      active: inStore.filter((s) => s.active).length,
      off: inStore.filter((s) => !s.active).length,
    }),
    [inStore],
  )

  const remove = async (s) => {
    if (!window.confirm(`Delete stylist ${s.name}?\n\nOld bills will still show the name.`)) return
    try {
      await api(`/api/staff/${s.id}`, { method: 'DELETE' })
      flash('ok', `${s.name} deleted`)
      load()
    } catch (e) {
      flash('error', e.message)
    }
  }

  return (
    <div className="access">
      <div className="access-head">
        <div>
          <h1>Staff</h1>
          <div className="hint">The stylists picked on each service when billing. Add new stylists, change their store, or delete them.</div>
        </div>
        <button className="btn primary lg" onClick={() => setEditing({ name: '', storeId: storeId || null, active: true })}><Plus size={17} /> Add stylist</button>
      </div>

      <div className="access-stats">
        <div className="access-stat"><Users size={18} /><div><b>{counts.all}</b><span>Stylists</span></div></div>
        <div className="access-stat"><UserCheck size={18} /><div><b>{counts.active}</b><span>Working now</span></div></div>
        <div className="access-stat"><UserX size={18} /><div><b>{counts.off}</b><span>Off</span></div></div>
      </div>

      <div className="access-bar">
        <div className="segmented">
          {[['all', 'All'], ['active', 'Working'], ['off', 'Off']].map(([id, label]) => (
            <button key={id} className={filter === id ? 'active' : ''} onClick={() => setFilter(id)}>
              {label} <span className="seg-count">{counts[id]}</span>
            </button>
          ))}
        </div>
        {stores.length > 1 && (
          <select className="text-input staff-store" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
            <option value="">All stores</option>
            {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
        <div className="access-search">
          <Search size={16} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search stylist name" />
        </div>
        <button className="btn ghost sm" onClick={load} title="Refresh now"><RefreshCw size={14} /> Refresh</button>
      </div>

      {msg && <div className={msg.type === 'ok' ? 'status ok' : 'error'}>{msg.text}</div>}

      <div className="access-table-wrap">
        <table className="access-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list === null && <tr><td colSpan={3} className="muted">Loading...</td></tr>}
            {list && shown.length === 0 && (
              <tr><td colSpan={3} className="muted">{list.length ? 'No stylists match.' : 'No stylists yet. Add the stylists so they can be picked on each service.'}</td></tr>
            )}
            {shown.map((s) => (
              <tr key={s.id} className={s.active ? '' : 'inactive'}>
                <td>
                  <div className="access-name">
                    <span className="user-avatar sm">{s.name[0]}</span>
                    <div>
                      <b>{s.name}</b>
                      <div className="hint">Added {day(s.createdAt)}</div>
                    </div>
                  </div>
                </td>
                <td>{s.active ? <span className="access-status on">Working</span> : <span className="access-status off">Off</span>}</td>
                <td>
                  <div className="access-actions">
                    <button className="btn ghost sm" onClick={() => setEditing(s)}><Pencil size={14} /> Edit</button>
                    <button className="icon-btn danger-hover" onClick={() => remove(s)} title="Delete stylist"><Trash2 size={15} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <StylistForm
          value={editing}
          stores={stores}
          onCancel={() => setEditing(null)}
          onSaved={(text) => {
            setEditing(null)
            flash('ok', text)
            load()
          }}
        />
      )}
    </div>
  )
}
