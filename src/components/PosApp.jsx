'use client'

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { CreditCard, Loader2, PauseCircle, Pencil, Save, Trash2, X } from 'lucide-react'
import Header from '@/components/Header'
import Catalog from '@/components/Catalog'
import CustomerBox from '@/components/CustomerBox'
import Cart from '@/components/Cart'
import PaymentModal from '@/components/PaymentModal'
import Receipt from '@/components/Receipt'
import ReturnModal from '@/components/ReturnModal'
import DevicesModal from '@/components/DevicesModal'
import ItemsManager from '@/components/ItemsManager'
import SettingsModal from '@/components/SettingsModal'
import Reports from '@/components/Reports'
import MembershipModal from '@/components/MembershipModal'
import useDevices, { beep } from '@/hooks/useDevices'
import useBarcodeScanner from '@/hooks/useBarcodeScanner'
import usePersistentState from '@/hooks/usePersistentState'
import { GENDERS, NO_DISCOUNT } from '@/lib/constants'
import { calcBill, inr } from '@/lib/billing'
import { api } from '@/lib/client-api'
import { cardFromScan } from '@/lib/membership'

// Browser-only settings (devices, last store) are read after the page has loaded
const noop = () => () => {}

export default function PosApp(props) {
  // false while rendering on the server and during hydration, true afterwards
  const ready = useSyncExternalStore(noop, () => true, () => false)
  if (!ready) {
    return (
      <div className="splash">
        <Loader2 className="spin" size={28} />
      </div>
    )
  }
  return <Pos {...props} />
}

const REFRESH_MS = 15000 // other counters' sales, stock and held bills show up within this time

// The unfinished bill is kept in this browser so a refresh or restart does not lose it
const draftKey = (userId) => `stylo3.draft.${userId}`
const readDraft = (userId) => {
  try {
    return JSON.parse(localStorage.getItem(draftKey(userId))) || null
  } catch {
    return null
  }
}

function Pos({ user, stores: initialStores, staff: initialStaff, business: initialBusiness }) {
  const admin = user.role === 'admin'
  const canReports = admin || user.role === 'manager'
  const [setup, setSetup] = useState({ stores: initialStores, staff: initialStaff, business: initialBusiness })
  const { stores, staff, business } = setup
  const [savedStore, setStore] = usePersistentState('storeId', stores[0]?.id)
  // Employees always bill at their own store
  const storeId = user.storeId || (stores.some((s) => s.id === savedStore) ? savedStore : stores[0]?.id)
  const storeName = stores.find((s) => s.id === storeId)?.name || ''
  const [view, setView] = useState('billing') // 'billing' | 'reports' (admin only)
  const [audience, setAudience] = useState('men') // which services the catalog shows

  const [catalog, setCatalog] = useState({ items: [], stock: {} })
  const [catalogError, setCatalogError] = useState('')
  const [held, setHeld] = useState([])

  const [draft] = useState(() => readDraft(user.id))
  const draftOk = draft && draft.storeId === storeId
  const [customer, setCustomerState] = useState(draftOk ? draft.customer : null)
  const [gender, setGender] = useState(draftOk ? draft.gender : '')
  const [lines, setLines] = useState(draftOk ? draft.lines : [])
  // Bill discount: { type: 'percent' | 'flat', value }
  const [discount, setDiscount] = useState((draftOk && draft.discount) || NO_DISCOUNT)
  // Admin correcting a saved bill: { billNo, date, total, stockBack, walletBack, customerId }
  const [editing, setEditing] = useState(draftOk ? draft.editing || null : null)
  const [showSettings, setShowSettings] = useState(false)
  const [showPay, setShowPay] = useState(false)
  const [completed, setCompleted] = useState(null)
  const [showHeld, setShowHeld] = useState(false)
  const [showReturn, setShowReturn] = useState(false)
  const [showItems, setShowItems] = useState(false)
  const [showDevices, setShowDevices] = useState(false)
  // Membership window: { cardNo, key } (key re-opens it when another card is scanned)
  const [membership, setMembership] = useState(null)
  const [error, setError] = useState('')
  const [lastScan, setLastScan] = useState(null)
  const [toast, setToast] = useState(null)

  const devices = useDevices(storeId)
  // While editing a bill, its own products count as available (they go back into stock when it is saved)
  const stock = useMemo(() => {
    if (!editing?.stockBack) return catalog.stock
    const s = { ...catalog.stock }
    for (const [id, q] of Object.entries(editing.stockBack)) s[id] = (s[id] || 0) + q
    return s
  }, [catalog.stock, editing])
  const sellable = catalog.items

  const loadCatalog = useCallback(() => {
    if (!storeId) return
    api(`/api/catalog?storeId=${storeId}`)
      .then((d) => {
        setCatalog({ items: d.items, stock: d.stock })
        setCatalogError('')
        // Keep the open bill in line with the latest names and prices; drop items that were removed
        const byId = Object.fromEntries(d.items.map((i) => [i.id, i]))
        setLines((ls) => {
          const next = ls
            .filter((l) => byId[l.id] || l.fromBill)
            .map((l) => {
              const c = byId[l.id]
              // Lines of a bill being edited keep the price they were billed at
              if (l.fromBill) return c ? { ...l, priceMax: c.priceMax, priceMin: Math.min(c.price, l.price) } : l
              const price = c.priceMax ? Math.min(c.priceMax, Math.max(c.price, l.price)) : c.price
              return { ...l, name: c.name, category: c.category, gst: c.gst, hsn: c.hsn, mrp: c.mrp, priceMax: c.priceMax, priceMin: c.price, price }
            })
          return next.length === ls.length && next.every((l, i) => l.price === ls[i].price && l.name === ls[i].name) ? ls : next
        })
      })
      .catch((e) => setCatalogError(e.message))
  }, [storeId])

  // Stores, stylists and business details (changed by the admin in Settings)
  const loadSetup = useCallback(() => {
    api('/api/auth/me')
      .then((d) => setSetup({ stores: d.stores, staff: d.staff, business: d.business }))
      .catch(() => {})
  }, [])

  const loadHeld = useCallback(() => {
    if (!storeId) return
    api(`/api/held?storeId=${storeId}`)
      .then((d) => setHeld(d.held))
      .catch(() => {})
  }, [storeId])

  useEffect(() => {
    loadCatalog()
    loadHeld()
  }, [loadCatalog, loadHeld])

  // Real time: refresh every few seconds and whenever this window comes back into focus
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      loadCatalog()
      loadHeld()
      loadSetup()
    }
    const timer = setInterval(refresh, REFRESH_MS)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [loadCatalog, loadHeld, loadSetup])

  // Save the unfinished bill on every change
  useEffect(() => {
    if (lines.length || customer || gender || editing) localStorage.setItem(draftKey(user.id), JSON.stringify({ storeId, customer, gender, lines, discount, editing }))
    else localStorage.removeItem(draftKey(user.id))
  }, [user.id, storeId, customer, gender, lines, discount, editing])

  const totals = useMemo(() => calcBill(lines, discount), [lines, discount])

  // Keeps the discount between 0 and 100% / the bill amount
  const changeDiscount = (type, raw) => {
    const gross = calcBill(lines, NO_DISCOUNT).gross
    let value = raw === '' ? '' : Math.max(0, Number(raw) || 0)
    if (value !== '') value = Math.min(value, type === 'percent' ? 100 : gross)
    setDiscount({ type, value })
    setError('')
  }
  const cartQty = useMemo(() => lines.reduce((m, l) => ({ ...m, [l.id]: (m[l.id] || 0) + l.qty }), {}), [lines])

  // Returns an error message, or null when the item was added
  const addItem = (item) => {
    setError('')
    if (item.type === 'product') {
      const available = stock[item.id] ?? 0
      const existing = lines.find((l) => l.id === item.id)
      const inCart = existing?.qty || 0
      if (available <= inCart) return available === 0 ? `${item.name} is out of stock` : `Only ${available} in stock`
      if (existing) {
        setLines((ls) => ls.map((l) => (l.id === item.id ? { ...l, qty: l.qty + 1 } : l)))
        return null
      }
    }
    // Services always add a new line (each can have a different stylist)
    // Range-priced services start at the lowest price; the cashier can change the amount in the bill
    setLines((ls) => [...ls, { ...item, priceMin: item.price, key: `${Date.now()}-${ls.length}`, qty: 1, discount: 0, staffId: '' }])
    return null
  }

  const updateLine = (key, patch) => {
    setError('')
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  }
  const removeLine = (key) => setLines((ls) => ls.filter((l) => l.key !== key))

  // Picking a customer also picks their saved gender
  const pickGender = (g) => {
    setGender(g)
    if (g) setAudience(g === 'female' ? 'women' : 'men')
  }

  const setCustomer = (c) => {
    setCustomerState(c)
    if (c?.gender) pickGender(c.gender)
  }

  const reset = () => {
    setCustomerState(null)
    setGender('')
    setLines([])
    setDiscount(NO_DISCOUNT)
    setEditing(null)
    setError('')
  }

  const showToast = (type, text) => {
    setToast({ type, text, id: Date.now() })
    setTimeout(() => setToast((t) => (t?.text === text ? null : t)), 2500)
  }

  // Scans from a barcode scanner when the search box is not focused
  useBarcodeScanner((code) => {
    const item = sellable.find((i) => i.barcode === code || (i.sku || '').toLowerCase() === code.toLowerCase())
    if (showDevices) {
      setLastScan({ code, item })
      if (devices.settings.scanner.beep) beep(!!item)
      return
    }
    // The QR code on a membership card opens the card
    const cardNo = !item && cardFromScan(code)
    if (cardNo && !showPay) {
      if (devices.settings.scanner.beep) beep(true)
      setMembership({ cardNo, key: Date.now() })
      return
    }
    if (view !== 'billing' || showPay || completed || showReturn || showHeld || showItems || membership) return
    const err = item ? addItem(item) : `No item found for barcode ${code}`
    if (devices.settings.scanner.beep) beep(!err)
    showToast(err ? 'error' : 'success', err || `Added ${item.name}`)
  }, devices.settings.scanner.enabled)

  const startPayment = () => {
    if (!lines.length) return
    if (!gender) {
      setError('Select Male or Female for this customer')
      return
    }
    const noStylist = lines.find((l) => l.type === 'service' && !l.staffId)
    if (noStylist) {
      setError(`Select the stylist for ${noStylist.name}`)
      return
    }
    const short = lines.find((l) => l.type === 'product' && l.qty > (stock[l.id] ?? 0))
    if (short) {
      setError(`Only ${stock[short.id] ?? 0} of ${short.name} left in stock`)
      return
    }
    setError('')
    setShowPay(true)
  }

  // Keyboard shortcuts: F2 search, F9 pay, Esc close dialogs
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'F2') {
        e.preventDefault()
        document.getElementById('catalog-search')?.focus()
      } else if (e.key === 'F9') {
        e.preventDefault()
        if (view === 'billing' && !showPay && !completed && !membership) startPayment()
      } else if (e.key === 'Escape') {
        // The payment dialog handles Escape itself
        setShowHeld(false)
        setShowReturn(false)
        setShowDevices(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Saves the bill on the server. Returns an error message, or nothing on success.
  const completeBill = async (payments) => {
    try {
      const { bill } = await api(editing ? `/api/bills/${encodeURIComponent(editing.billNo)}` : '/api/bills', {
        method: editing ? 'PUT' : 'POST',
        body: {
          storeId,
          customerId: customer?.id || null,
          gender,
          lines: lines.map((l) => ({ itemId: l.id, qty: l.qty, staffId: l.staffId || null, ...(l.priceMax ? { price: l.price } : {}) })),
          discount: { type: discount.type, value: Number(discount.value) || 0 },
          payments,
        },
      })
      setCompleted({ ...bill, business, wasEdit: !!editing })
      setShowPay(false)
      loadCatalog()
    } catch (e) {
      loadCatalog()
      return e.message
    }
  }

  const holdBill = async () => {
    if (!lines.length || editing) return
    try {
      await api('/api/held', { method: 'POST', body: { storeId, customer, gender, lines, discount } })
      reset()
      loadHeld()
    } catch (e) {
      setError(e.message)
    }
  }

  const resumeBill = async (h) => {
    if (editing) {
      setError(`Save or discard the changes to bill ${editing.billNo} first`)
      setShowHeld(false)
      return
    }
    try {
      await api(`/api/held/${h.id}`, { method: 'DELETE' })
    } catch (e) {
      setError(e.message)
      return
    }
    if (lines.length) await holdBill()
    if (admin) setStore(h.storeId)
    setCustomerState(h.customer || null)
    pickGender(h.gender || h.customer?.gender || '')
    // Prices may have changed while the bill was on hold: use the current catalog
    const current = Object.fromEntries(sellable.map((i) => [i.id, i]))
    const restored = h.lines
      .filter((l) => current[l.id])
      .map((l) => {
        const c = current[l.id]
        // Keep the amount picked for a range-priced service if it is still inside the range
        const price = c.priceMax && l.price >= c.price && l.price <= c.priceMax ? l.price : c.price
        return { ...c, price, priceMin: c.price, key: l.key, qty: l.qty, staffId: l.staffId, discount: 0 }
      })
    setLines(restored)
    setDiscount(h.discount || NO_DISCOUNT)
    if (restored.length < h.lines.length) setError('Some items on the held bill are no longer available and were removed')
    setShowHeld(false)
    loadHeld()
  }

  // Membership card money already on the bill being edited can be used again without a new OTP
  const membershipFree = useMemo(() => {
    const free = {}
    for (const p of editing?.membershipBack || []) free[p.cardNo] = (free[p.cardNo] || 0) + p.amount
    return free
  }, [editing])

  // Admin: open a saved bill in the billing screen to correct it
  const startEdit = async (bill) => {
    if (editing && !window.confirm(`Discard the changes to bill ${editing.billNo}?`)) return
    if (lines.length && !editing) await holdBill() // the open bill is kept in Held bills
    let c = null
    if (bill.customer?.phone) {
      c = await api(`/api/customers?phone=${bill.customer.phone}`).then((d) => d.customer).catch(() => null)
    }
    const stockBack = {}
    for (const r of bill.totals.rows) if (r.type === 'product') stockBack[r.id] = (stockBack[r.id] || 0) + r.qty
    const walletBack = bill.payments.filter((p) => p.mode === 'wallet').reduce((s, p) => s + p.amount, 0)
    setStore(bill.storeId)
    setCustomerState(c)
    pickGender(bill.gender)
    setLines(
      bill.totals.rows.map((r) => ({
        id: r.id,
        type: r.type,
        name: r.name,
        category: r.category,
        hsn: r.hsn,
        gst: r.gst,
        mrp: r.mrp,
        price: r.price,
        priceMin: r.price,
        priceMax: null,
        key: r.key,
        qty: r.qty,
        staffId: r.staffId || '',
        discount: 0,
        fromBill: true,
      })),
    )
    // The saved discount comes back as a rupee amount
    setDiscount(bill.totals.discount > 0 ? { type: 'flat', value: bill.totals.discount } : NO_DISCOUNT)
    const membershipBack = bill.payments.filter((p) => p.mode === 'membership').map((p) => ({ cardNo: p.ref, amount: p.amount }))
    setEditing({ billNo: bill.billNo, date: bill.date, total: bill.totals.grandTotal, stockBack, walletBack, membershipBack, customerId: c?.id || null })
    setError('')
    setView('billing')
  }

  const discardEdit = () => {
    if (!window.confirm(`Discard the changes to bill ${editing.billNo}? The saved bill stays as it is.`)) return
    reset()
    setView('reports')
  }

  // Wallet money paid on the bill being edited goes back to the same customer when it is saved
  const payCustomer = customer && editing?.walletBack && customer.id === editing.customerId ? { ...customer, wallet: customer.wallet + editing.walletBack } : customer

  const logout = async () => {
    if (lines.length && !window.confirm('The current bill is not saved. Log out anyway?')) return
    await fetch('/api/auth/logout', { method: 'POST' })
    // Full page load so nothing from this session stays in memory
    window.location.replace('/login')
  }

  return (
    <div className="app">
      <Header
        user={user}
        onLogout={logout}
        view={view}
        onViewChange={setView}
        stores={stores}
        storeId={storeId}
        onStoreChange={setStore}
        storeLocked={lines.length > 0 || !!editing || !!user.storeId}
        heldCount={held.length}
        onShowHeld={() => setShowHeld(true)}
        onShowReturn={() => setShowReturn(true)}
        onShowMembership={() => setMembership({ cardNo: null, key: Date.now() })}
        onShowDevices={admin ? () => setShowDevices(true) : null}
        onShowItems={admin ? () => setShowItems(true) : null}
        onShowSettings={admin ? () => setShowSettings(true) : null}
        printerState={
          devices.settings.printer.mode === 'browser' ? 'system' : devices.directReady ? 'connected' : 'disconnected'
        }
      />

      {view === 'reports' && canReports ? (
        <main className="reports-page">
          <Reports stores={stores} business={business} devices={devices} canChange={admin} lockedStore={admin ? null : user.storeId} onEditBill={startEdit} />
        </main>
      ) : (
        <main className="layout">
          <Catalog items={sellable} stock={stock} cartQty={cartQty} onAdd={addItem} audience={audience} onAudienceChange={setAudience} />

          <section className={'bill panel' + (editing ? ' editing' : '')}>
            {editing && (
              <div className="edit-banner">
                <Pencil size={16} />
                <div className="grow">
                  <b>Editing bill {editing.billNo}</b>
                  <div className="hint">
                    {new Date(editing.date).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' })} · was {inr(editing.total)}
                  </div>
                </div>
                <button className="btn ghost sm" onClick={discardEdit}><X size={14} /> Discard</button>
              </div>
            )}
            <div className="bill-section">
              <CustomerBox customer={customer} onSelect={setCustomer} />
              <div className="gender-pick">
                <span>Customer</span>
                <div className="segmented">
                  {GENDERS.map((g) => (
                    <button
                      key={g.id}
                      className={gender === g.id ? 'active' : ''}
                      onClick={() => {
                        pickGender(g.id)
                        setError('')
                      }}
                    >
                      {g.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="bill-head">
              <div>
                <h3>{editing ? `Bill ${editing.billNo}` : 'Current bill'}</h3>
                <span className="hint">{totals.itemCount} {totals.itemCount === 1 ? 'item' : 'items'} · {storeName}</span>
              </div>
              {lines.length > 0 && !editing && (
                <button className="btn ghost sm" onClick={reset}>
                  <Trash2 size={14} /> Clear
                </button>
              )}
            </div>

            <Cart rows={totals.rows} stock={stock} staff={staff.filter((s) => !s.storeId || s.storeId === storeId)} onUpdate={updateLine} onRemove={removeLine} />

            <div className="summary">
              {totals.cgst + totals.sgst > 0 && (
                <div
                  className="summary-row light"
                  title={totals.gstSummary.map((g) => `GST ${g.rate}%: ${inr(g.cgst + g.sgst)}`).join(' · ')}
                >
                  <span>GST included ({totals.gstSummary.map((g) => `${g.rate}%`).join(' + ')})</span>
                  <span>{inr(totals.cgst + totals.sgst)}</span>
                </div>
              )}
              {totals.roundOff !== 0 && (
                <div className="summary-row light"><span>Round off</span><span>{inr(totals.roundOff)}</span></div>
              )}
              <div className="summary-total">
                <span>Total</span>
                {lines.length > 0 && (
                  <div className="disc-input">
                    <span className="disc-label">Discount</span>
                    <div className="seg" role="group" aria-label="Discount type">
                      {[['percent', '%'], ['flat', '₹']].map(([t, label]) => (
                        <button key={t} type="button" className={discount.type === t ? 'active' : ''} onClick={() => changeDiscount(t, discount.value)} title={t === 'percent' ? 'Discount in percent' : 'Discount in rupees'}>
                          {label}
                        </button>
                      ))}
                    </div>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="0"
                      aria-label="Discount"
                      value={discount.value || ''}
                      onChange={(e) => changeDiscount(discount.type, e.target.value)}
                    />
                  </div>
                )}
                <div className="total-amount">
                  <b>{inr(totals.grandTotal)}</b>
                  {totals.discount > 0 && <small title={`Bill amount ${inr(totals.gross)}`}>−{inr(totals.discount)} discount</small>}
                </div>
              </div>
              {totals.savings > totals.discount && <div className="savings">Customer saves {inr(totals.savings)} on this bill</div>}
            </div>

            {(error || catalogError) && <div className="error">{error || catalogError}</div>}

            <div className="actions">
              {!editing && (
                <button className="btn outline lg" onClick={holdBill} disabled={!lines.length} title="Hold this bill">
                  <PauseCircle size={18} /> Hold
                </button>
              )}
              <button className="btn primary lg grow" onClick={startPayment} disabled={!lines.length}>
                {editing ? <Save size={18} /> : <CreditCard size={18} />} {editing ? 'Save changes' : 'Pay'} {inr(totals.grandTotal)} <kbd className="kbd-light">F9</kbd>
              </button>
            </div>
          </section>
        </main>
      )}

      {showPay && (
        <PaymentModal
          amount={totals.grandTotal}
          customer={payCustomer}
          cardSettings={devices.settings.card}
          membershipFree={membershipFree}
          membershipOtp={!!business.membership?.otp}
          onClose={() => setShowPay(false)}
          onComplete={completeBill}
        />
      )}

      {completed && (
        <Receipt
          bill={completed}
          devices={devices}
          isNew={!completed.wasEdit}
          title={completed.wasEdit ? 'Bill updated' : 'Bill saved'}
          closeLabel={completed.wasEdit ? 'Back to reports' : 'New bill'}
          onClose={() => {
            const back = completed.wasEdit
            setCompleted(null)
            reset()
            if (back) setView('reports')
          }}
        />
      )}

      {showReturn && (
        <ReturnModal storeId={storeId} store={storeName} onDone={loadCatalog} onClose={() => setShowReturn(false)} />
      )}

      {membership && (
        <MembershipModal
          key={membership.key}
          storeId={storeId}
          business={business}
          admin={admin}
          canChangePlan={canReports}
          customer={customer}
          cardSettings={devices.settings.card}
          initialCardNo={membership.cardNo}
          onClose={() => setMembership(null)}
        />
      )}

      {showItems && <ItemsManager stores={stores} onChanged={loadCatalog} onClose={() => setShowItems(false)} />}

      {showSettings && (
        <SettingsModal
          business={business}
          stores={stores}
          onBusinessSaved={(b) => setSetup((s) => ({ ...s, business: b }))}
          onStoreSaved={(st) => setSetup((s) => ({ ...s, stores: s.stores.map((x) => (x.id === st.id ? st : x)) }))}
          onClose={() => {
            setShowSettings(false)
            loadSetup()
          }}
        />
      )}

      {showDevices && <DevicesModal devices={devices} lastScan={lastScan} onClose={() => setShowDevices(false)} />}

      {toast && <div key={toast.id} className={'toast ' + toast.type}>{toast.text}</div>}

      {showHeld && (
        <div className="overlay" onClick={() => setShowHeld(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>Held bills</h2>
              <button className="icon-btn" onClick={() => setShowHeld(false)}><X size={18} /></button>
            </div>
            {held.length === 0 && <div className="muted small">No held bills</div>}
            {held.map((h) => (
              <button key={h.id} className="held-row" onClick={() => resumeBill(h)}>
                <div>
                  <b>{h.customer?.name || 'Walk-in'}</b>
                  <div className="muted small">
                    {h.lines.length} items · {new Date(h.time).toLocaleTimeString('en-IN', { timeStyle: 'short' })}
                    {h.by ? ` · ${h.by}` : ''}
                  </div>
                </div>
                <span>{inr(calcBill(h.lines.map((l) => ({ ...l, discount: 0 })), h.discount || NO_DISCOUNT).grandTotal)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
