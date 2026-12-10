import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { CalendarDays, ChevronDown, LogOut, Scissors, Settings, ShieldCheck } from 'lucide-react'

// The signed-in person at the top right. Click it for account and admin options.
export default function ProfileMenu({ user, onLogout, onShowSettings }) {
  const [open, setOpen] = useState(false)
  const [today] = useState(() =>
    new Date().toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }),
  )
  const ref = useRef(null)
  const admin = user.role === 'admin'

  useEffect(() => {
    if (!open) return
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !ref.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  const pick = (fn) => () => {
    setOpen(false)
    fn()
  }

  return (
    <div className="profile" ref={ref}>
      <button className={'profile-btn' + (open ? ' open' : '')} onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        <span className="user-avatar">{user.name[0]}</span>
        <div className="profile-text">
          <div className="user-name">
            {user.name} <span className={'role-tag ' + user.role}>{admin ? 'Admin' : user.role === 'manager' ? 'Manager' : 'Staff'}</span>
          </div>
          <div className="user-date">
            <CalendarDays size={12} /> {today}
          </div>
        </div>
        <ChevronDown size={16} className="profile-caret" />
      </button>

      {open && (
        <div className="profile-menu" role="menu">
          <div className="profile-menu-head">
            <b>{user.name}</b>
            <span>@{user.username}{user.storeName ? ` · ${user.storeName}` : user.role !== 'employee' ? ' · All stores' : ''}</span>
          </div>
          {admin && (
            <>
              <Link href="/access" className="profile-item" role="menuitem" onClick={() => setOpen(false)}>
                <ShieldCheck size={16} />
                <div>
                  <div>Users &amp; access</div>
                  <small>Logins, passwords (yours too), sign out</small>
                </div>
              </Link>
              <Link href="/staff" className="profile-item" role="menuitem" onClick={() => setOpen(false)}>
                <Scissors size={16} />
                <div>
                  <div>Staff</div>
                  <small>Stylists: add, edit, delete</small>
                </div>
              </Link>
              {onShowSettings && (
                <button className="profile-item" role="menuitem" onClick={pick(onShowSettings)}>
                  <Settings size={16} />
                  <div>
                    <div>Settings</div>
                    <small>Business details, stores, membership</small>
                  </div>
                </button>
              )}
              <div className="profile-sep" />
            </>
          )}
          <button className="profile-item danger" role="menuitem" onClick={pick(onLogout)}>
            <LogOut size={16} /> <div>Log out</div>
          </button>
        </div>
      )}
    </div>
  )
}
