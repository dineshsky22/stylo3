import { useState } from 'react'
import { Save, X } from 'lucide-react'
import { api } from '@/lib/client-api'

// Any user can change their own password
export default function PasswordModal({ onClose }) {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' })
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  const save = async (e) => {
    e.preventDefault()
    setError('')
    if (form.next !== form.confirm) return setError('New passwords do not match')
    setBusy(true)
    try {
      await api('/api/auth/password', { method: 'POST', body: { current: form.current, next: form.next } })
      setDone(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <div className="modal-head">
          <h2>Change password</h2>
          <button type="button" className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>
        {done ? (
          <>
            <div className="status ok">Password changed</div>
            <button type="button" className="btn primary block" onClick={onClose}>Done</button>
          </>
        ) : (
          <>
            {[['current', 'Current password', 'current-password'], ['next', 'New password (min 6 characters)', 'new-password'], ['confirm', 'Type the new password again', 'new-password']].map(([k, label, ac]) => (
              <label key={k}>
                <div className="field-label">{label}</div>
                <input className="text-input" type="password" autoComplete={ac} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
              </label>
            ))}
            {error && <div className="error">{error}</div>}
            <button className="btn primary block lg" disabled={busy}><Save size={16} /> Change password</button>
          </>
        )}
      </form>
    </div>
  )
}
