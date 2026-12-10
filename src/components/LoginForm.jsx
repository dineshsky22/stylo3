'use client'

import { useState } from 'react'
import { Eye, EyeOff, Lock, LogIn, User } from 'lucide-react'

export default function LoginForm({ storeNames = [], business }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    if (!username.trim() || !password) return setError('Enter your username and password')
    setBusy(true)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not sign in')
      // Full page load so the app starts fresh for this user
      // Back to the membership card that was scanned, if any
      const next = new URLSearchParams(window.location.search).get('next') || ''
      window.location.replace(/^\/m\/[A-Za-z0-9%-]+$/.test(next) ? next : '/')
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-brand">
        <div className="login-mark">
          <span className="brand-word">{(business?.name || 'STYLO 3').toUpperCase()}</span>
          {business?.tagline !== '' && <span className="brand-tag">{(business?.tagline || 'Unisex Salon').toUpperCase()}</span>}
        </div>
        <p className="login-tagline">Billing &amp; retail counter</p>
        {storeNames.length > 0 && <div className="login-foot">{storeNames.join(' · ')}</div>}
      </div>

      <div className="login-panel">
        <form className="login-card" onSubmit={submit}>
          <div>
            <h1>Sign in</h1>
            <p className="hint">Use the login given by your salon admin</p>
          </div>

          <label className="login-field">
            <span>Username</span>
            <div className="input-icon">
              <User size={16} />
              <input autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Your username" />
            </div>
          </label>

          <label className="login-field">
            <span>Password</span>
            <div className="input-icon">
              <Lock size={16} />
              <input
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
              />
              <button type="button" className="icon-btn" onClick={() => setShow(!show)} title={show ? 'Hide password' : 'Show password'}>
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>

          {error && <div className="error">{error}</div>}

          <button className="btn primary xl block" type="submit" disabled={busy}>
            <LogIn size={18} /> {busy ? 'Signing in…' : 'Sign in'}
          </button>

        </form>
      </div>
    </div>
  )
}
