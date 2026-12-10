import { useCallback, useEffect, useMemo, useState } from 'react'
import { Eye, KeyRound, LogOut, Pencil, Plus, RefreshCw, Save, Search, ShieldCheck, Trash2, UserCheck, Users, X } from 'lucide-react'
import { api } from '@/lib/client-api'

const REFRESH_MS = 15000

const ROLE_LABEL = { admin: 'Admin', manager: 'Manager', employee: 'Staff' }

const when = (d) =>
  d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Never'

function LoginForm({ value, stores, me, onCancel, onSaved }) {
  const [form, setForm] = useState(value)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const self = form.id === me.id

  const save = async (e) => {
    e.preventDefault()
    setError('')
    if (form.password && form.password !== form.confirm) return setError('Passwords do not match')
    setBusy(true)
    try {
      const body = { name: form.name, username: form.username, role: form.role, storeId: form.storeId, active: form.active, password: form.password }
      if (form.id) await api(`/api/users/${form.id}`, { method: 'PATCH', body })
      else await api('/api/users', { method: 'POST', body })
      onSaved(form.id ? `${form.name} updated` : `Login created for ${form.name}`)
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
          <h2>{form.id ? `Edit ${value.name}` : 'New login'}</h2>
          <button type="button" className="icon-btn" onClick={onCancel}><X size={18} /></button>
        </div>
        <div className="form-grid">
          <label>
            <div className="field-label">Full name *</div>
            <input className="text-input" autoFocus value={form.name} onChange={(e) => set({ name: e.target.value })} />
          </label>
          <label>
            <div className="field-label">Username *</div>
            <input className="text-input" value={form.username} autoComplete="off" onChange={(e) => set({ username: e.target.value.toLowerCase().trim() })} />
          </label>
          <label>
            <div className="field-label">Access</div>
            <select className="text-input" value={form.role} disabled={self} onChange={(e) => set({ role: e.target.value })}>
              <option value="employee">Staff - billing only</option>
              <option value="manager">Manager - billing, view bills &amp; download reports</option>
              <option value="admin">Admin - full control</option>
            </select>
          </label>
          <label>
            <div className="field-label">Store {form.role === 'employee' ? '*' : ''}</div>
            {form.role !== 'admin' ? (
              <select className="text-input" value={form.storeId || ''} onChange={(e) => set({ storeId: e.target.value })}>
                <option value="">{form.role === 'manager' ? 'All stores' : 'Choose store'}</option>
                {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            ) : (
              <input className="text-input" value="All stores" disabled />
            )}
          </label>
          <label>
            <div className="field-label">{form.id ? 'New password' : 'Password *'}</div>
            <input className="text-input" type="password" autoComplete="new-password" value={form.password} onChange={(e) => set({ password: e.target.value })} placeholder={form.id ? 'Leave empty to keep' : 'Min 6 characters'} />
          </label>
          <label>
            <div className="field-label">Type the password again</div>
            <input className="text-input" type="password" autoComplete="new-password" value={form.confirm} disabled={!form.password} onChange={(e) => set({ confirm: e.target.value })} />
          </label>
        </div>
        {form.role === 'manager' && (
          <div className="hint">A manager can bill, sell membership cards, see every bill and the reports, and download Excel. A manager cannot edit or cancel bills, or change items, prices, settings or logins.</div>
        )}
        <label className={'toggle-row' + (self ? ' disabled' : '')}>
          <div>
            <div className="toggle-label">Can sign in</div>
            <div className="hint">Turn off when someone leaves. Their old bills stay in the reports.</div>
          </div>
          <input type="checkbox" className="switch" checked={form.active} disabled={self} onChange={(e) => set({ active: e.target.checked })} />
        </label>
        {form.id && form.password && !self && <div className="hint">Changing the password signs {value.name} out on every device.</div>}
        {error && <div className="error">{error}</div>}
        <div className="form-actions">
          <button type="button" className="btn outline" onClick={onCancel}>Cancel</button>
          <button className="btn primary grow" disabled={busy}><Save size={16} /> {form.id ? 'Save changes' : 'Create login'}</button>
        </div>
      </form>
    </div>
  )
}

// Admin page: every login that can use the software, who is signed in, and full control over each one
export default function AccessManager({ me, stores }) {
  const [users, setUsers] = useState(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [editing, setEditing] = useState(null)
  const [msg, setMsg] = useState(null)
  const [updatedAt, setUpdatedAt] = useState(null)

  const flash = useCallback((type, text) => {
    setMsg({ type, text })
    if (type === 'ok') setTimeout(() => setMsg(null), 3000)
  }, [])

  const load = useCallback(
    () =>
      api('/api/users')
        .then((d) => {
          setUsers(d.users)
          setUpdatedAt(new Date())
        })
        .catch((e) => flash('error', e.message)),
    [flash],
  )

  useEffect(() => {
    load()
    const t = setInterval(load, REFRESH_MS)
    window.addEventListener('focus', load)
    return () => {
      clearInterval(t)
      window.removeEventListener('focus', load)
    }
  }, [load])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (users || []).filter((u) => {
      if (filter === 'admin' && u.role !== 'admin') return false
      if (filter === 'manager' && u.role !== 'manager') return false
      if (filter === 'employee' && u.role !== 'employee') return false
      if (filter === 'disabled' && u.active) return false
      return !q || u.name.toLowerCase().includes(q) || u.username.includes(q)
    })
  }, [users, query, filter])

  const counts = useMemo(() => {
    const list = users || []
    return {
      all: list.length,
      admin: list.filter((u) => u.role === 'admin').length,
      manager: list.filter((u) => u.role === 'manager').length,
      employee: list.filter((u) => u.role === 'employee').length,
      disabled: list.filter((u) => !u.active).length,
      online: list.filter((u) => u.active && u.signedIn > 0).length,
    }
  }, [users])

  const signOut = async (u) => {
    if (!window.confirm(`Sign ${u.name} out on every device?`)) return
    try {
      await api(`/api/users/${u.id}/sign-out`, { method: 'POST' })
      flash('ok', `${u.name} is signed out`)
      load()
    } catch (e) {
      flash('error', e.message)
    }
  }

  const remove = async (u) => {
    if (!window.confirm(`Delete the login "${u.username}" for good?`)) return
    try {
      await api(`/api/users/${u.id}`, { method: 'DELETE' })
      flash('ok', `${u.name} deleted`)
      load()
    } catch (e) {
      flash('error', e.message)
    }
  }

  const openNew = () => setEditing({ name: '', username: '', role: 'employee', storeId: stores[0]?.id || '', active: true, password: '', confirm: '' })

  return (
    <div className="access">
      <div className="access-head">
        <div>
          <h1>Users &amp; access</h1>
          <div className="hint">Who can sign in to the software. Admins have full control; managers can also see bills and reports; staff can only bill at their store.</div>
        </div>
        <button className="btn primary lg" onClick={openNew}><Plus size={17} /> New login</button>
      </div>

      <div className="access-stats">
        <div className="access-stat"><Users size={18} /><div><b>{counts.all}</b><span>Logins</span></div></div>
        <div className="access-stat"><ShieldCheck size={18} /><div><b>{counts.admin}</b><span>Admins</span></div></div>
        <div className="access-stat"><Eye size={18} /><div><b>{counts.manager}</b><span>Managers</span></div></div>
        <div className="access-stat"><KeyRound size={18} /><div><b>{counts.employee}</b><span>Staff</span></div></div>
        <div className="access-stat"><UserCheck size={18} /><div><b>{counts.online}</b><span>Signed in now</span></div></div>
      </div>

      <div className="access-bar">
        <div className="segmented">
          {[['all', 'All'], ['admin', 'Admins'], ['manager', 'Managers'], ['employee', 'Staff'], ['disabled', 'Disabled']].map(([id, label]) => (
            <button key={id} className={filter === id ? 'active' : ''} onClick={() => setFilter(id)}>
              {label} <span className="seg-count">{counts[id]}</span>
            </button>
          ))}
        </div>
        <div className="access-search">
          <Search size={16} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or username" />
        </div>
        <button className="btn ghost sm" onClick={load} title="Refresh now">
          <RefreshCw size={14} /> {updatedAt ? `Updated ${updatedAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : 'Loading'}
        </button>
      </div>

      {msg && <div className={msg.type === 'ok' ? 'status ok' : 'error'}>{msg.text}</div>}

      <div className="access-table-wrap">
        <table className="access-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Access</th>
              <th>Store</th>
              <th>Status</th>
              <th>Last sign-in</th>
              <th>Created</th>
              <th className="num">Bills</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {users === null && (
              <tr><td colSpan={8} className="muted">Loading...</td></tr>
            )}
            {users && shown.length === 0 && (
              <tr><td colSpan={8} className="muted">No logins match.</td></tr>
            )}
            {shown.map((u) => {
              const self = u.id === me.id
              return (
                <tr key={u.id} className={u.active ? '' : 'inactive'}>
                  <td>
                    <div className="access-name">
                      <span className="user-avatar sm">{u.name[0]}</span>
                      <div>
                        <b>{u.name}</b>{self && <span className="hint"> (you)</span>}
                        <div className="hint">@{u.username}</div>
                      </div>
                    </div>
                  </td>
                  <td><span className={'role-tag ' + u.role}>{ROLE_LABEL[u.role]}</span></td>
                  <td>{u.role === 'admin' || (u.role === 'manager' && !u.storeId) ? 'All stores' : u.storeName || 'No store'}</td>
                  <td>
                    {!u.active ? (
                      <span className="access-status off">Disabled</span>
                    ) : u.signedIn > 0 ? (
                      <span className="access-status on">Signed in{u.signedIn > 1 ? ` on ${u.signedIn} devices` : ''}</span>
                    ) : (
                      <span className="access-status">Active</span>
                    )}
                  </td>
                  <td>{when(u.lastLoginAt)}</td>
                  <td>{when(u.createdAt)}</td>
                  <td className="num">{u.bills}</td>
                  <td>
                    <div className="access-actions">
                      <button className="btn ghost sm" onClick={() => setEditing({ ...u, password: '', confirm: '' })}><Pencil size={14} /> Edit</button>
                      {!self && u.signedIn > 0 && (
                        <button className="btn ghost sm" onClick={() => signOut(u)} title="Sign out on every device"><LogOut size={14} /> Sign out</button>
                      )}
                      {!self && (
                        <button className="icon-btn danger-hover" onClick={() => remove(u)} title="Delete login"><Trash2 size={15} /></button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {editing && (
        <LoginForm
          value={editing}
          stores={stores}
          me={me}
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
