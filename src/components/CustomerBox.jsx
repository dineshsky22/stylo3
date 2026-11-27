import { useState } from 'react'
import { Phone, Search, UserPlus, Wallet, X } from 'lucide-react'
import { inr } from '@/lib/billing'
import { GENDERS } from '@/lib/constants'
import { api } from '@/lib/client-api'

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/

export default function CustomerBox({ customer, onSelect }) {
  const [phone, setPhone] = useState('')
  const [form, setForm] = useState(null) // { name, gstin } when adding a new customer
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const search = async (e) => {
    e.preventDefault()
    setError('')
    if (phone.length !== 10) return setError('Enter a valid 10-digit mobile number')
    setBusy(true)
    try {
      const { customer: found } = await api(`/api/customers?phone=${phone}`)
      if (found) {
        onSelect(found)
        setForm(null)
      } else {
        setForm({ name: '', gstin: '', gender: '' })
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const addNew = async (e) => {
    e.preventDefault()
    const gstin = form.gstin.trim().toUpperCase()
    if (!form.name.trim()) return setError('Enter customer name')
    if (!form.gender) return setError('Select Male or Female')
    if (gstin && !GSTIN_RE.test(gstin)) return setError('Invalid GSTIN format')
    setBusy(true)
    try {
      const { customer: c } = await api('/api/customers', { method: 'POST', body: { phone, name: form.name.trim(), gender: form.gender, gstin } })
      onSelect(c)
      setForm(null)
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const clear = () => {
    onSelect(null)
    setPhone('')
    setForm(null)
    setError('')
  }

  if (customer) {
    return (
      <div className="customer-card">
        <div className="avatar">{customer.name[0]}</div>
        <div className="customer-info">
          <div className="customer-name">
            {customer.name}
            {customer.visits === 0 && <span className="tag">New</span>}
          </div>
          <div className="customer-meta">
            <span><Phone size={12} /> {customer.phone}</span>
            <span>{customer.visits} visits</span>
            <span className={customer.wallet > 0 ? 'wallet has' : 'wallet'}>
              <Wallet size={12} /> {inr(customer.wallet)}
            </span>
          </div>
          {customer.gstin && <div className="customer-meta">GSTIN {customer.gstin}</div>}
        </div>
        <button className="icon-btn" title="Remove customer" onClick={clear}>
          <X size={16} />
        </button>
      </div>
    )
  }

  return (
    <div className="customer-search">
      <form onSubmit={search} className="input-icon">
        <Phone size={16} />
        <input
          placeholder="Customer mobile number"
          value={phone}
          inputMode="numeric"
          maxLength={10}
          onChange={(e) => {
            setPhone(e.target.value.replace(/\D/g, ''))
            setForm(null)
            setError('')
          }}
        />
        <button className="btn soft sm" type="submit" disabled={busy}>
          <Search size={14} /> Find
        </button>
      </form>

      {form && (
        <form onSubmit={addNew} className="new-customer">
          <div className="new-customer-title">
            <UserPlus size={14} /> New customer · {phone}
          </div>
          <input autoFocus placeholder="Full name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <div className="segmented full">
            {GENDERS.map((g) => (
              <button type="button" key={g.id} className={form.gender === g.id ? 'active' : ''} onClick={() => setForm({ ...form, gender: g.id })}>
                {g.name}
              </button>
            ))}
          </div>
          <input
            placeholder="GSTIN (optional, for business invoice)"
            value={form.gstin}
            maxLength={15}
            onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
          />
          <button className="btn primary" type="submit" disabled={busy}>Add customer</button>
        </form>
      )}

      {error ? <div className="field-error">{error}</div> : !form && <div className="hint">Skip for walk-in customer</div>}
    </div>
  )
}
