import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Eye, EyeOff, PackagePlus, Pencil, Plus, Scissors, Search, ShoppingBag, X } from 'lucide-react'
import { GST_RATES } from '@/lib/constants'
import { api } from '@/lib/client-api'
import { inr, priceLabel } from '@/lib/billing'
import CategoryIcon from './CategoryIcon'


const TABS = [
  { id: 'service', label: 'Services', icon: Scissors },
  { id: 'product', label: 'Retail Products', icon: ShoppingBag },
]

const GENDER_OPTIONS = [
  { value: 'men', label: 'Men' },
  { value: 'women', label: 'Women' },
  { value: 'unisex', label: 'Unisex' },
]
const genderName = (g) => GENDER_OPTIONS.find((o) => o.value === g)?.label || 'Unisex'

const emptyItem = (type, gender = 'men') => ({
  type,
  gender: type === 'service' ? gender : 'unisex',
  name: '',
  category: '',
  price: '',
  priceMax: '',
  mrp: '',
  gst: 0,
  hsn: '',
  sku: '',
  barcode: '',
  unit: 'pc',
  active: true,
})

const toNum = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v))

function validate(form, items, editingId) {
  const e = {}
  const others = items.filter((i) => i.id !== editingId)
  const name = form.name.trim()
  if (!name) e.name = 'Name is required'
  else if (others.some((i) => i.type === form.type && i.gender === form.gender && i.name.trim().toLowerCase() === name.toLowerCase() && i.price === toNum(form.price)))
    e.name = 'This item already exists at the same price'
  if (!form.category.trim()) e.category = 'Category is required'
  const price = toNum(form.price)
  if (!(price > 0)) e.price = 'Enter a selling price above 0'
  if (form.type === 'service' && form.priceMax !== '' && !(toNum(form.priceMax) > price)) e.priceMax = 'Must be more than the starting price'
  if (form.type === 'product') {
    const mrp = toNum(form.mrp)
    if (form.mrp !== '' && !(mrp > 0)) e.mrp = 'Enter a valid MRP'
    else if (mrp < price) e.mrp = 'MRP cannot be less than the selling price'
    const sku = form.sku.trim().toLowerCase()
    if (sku && others.some((i) => (i.sku || '').toLowerCase() === sku)) e.sku = 'SKU is already used by another item'
    const bc = form.barcode.trim()
    if (bc && !/^[0-9A-Za-z-]{4,20}$/.test(bc)) e.barcode = 'Barcode should be 4-20 letters or digits'
    else if (bc && others.some((i) => i.barcode === bc)) e.barcode = 'Barcode is already used by another item'
  }
  if (form.hsn && !/^\d{4,8}$/.test(form.hsn.trim())) e.hsn = 'HSN/SAC should be 4 to 8 digits'
  return e
}

function ItemForm({ initial, items, stores, categories, onSave, onCancel }) {
  const editingId = initial.id
  const [form, setForm] = useState({
    ...initial,
    price: String(initial.price ?? ''),
    priceMax: initial.priceMax ? String(initial.priceMax) : '',
    mrp: initial.mrp ? String(initial.mrp) : '',
    sku: initial.sku || '',
    barcode: initial.barcode || '',
    hsn: initial.hsn || '',
  })
  const [stock, setStock] = useState(() => Object.fromEntries(stores.map((s) => [s.id, String(initial.stock?.[s.id] ?? 0)])))
  const [serverError, setServerError] = useState('')
  const [busy, setBusy] = useState(false)
  const [touched, setTouched] = useState(false)
  const errors = validate(form, items, editingId)
  const stockErrors = Object.fromEntries(
    stores.filter((s) => !/^\d+$/.test(stock[s.id])).map((s) => [s.id, 'Whole number']),
  )
  const valid = !Object.keys(errors).length && (form.type === 'service' || !Object.keys(stockErrors).length)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const isProduct = form.type === 'product'
  const showErr = (k) => touched && errors[k] && <div className="field-error">{errors[k]}</div>

  const save = async () => {
    setTouched(true)
    if (!valid) return
    const item = {
      type: form.type,
      name: form.name.trim(),
      category: form.category.trim(),
      price: Number(form.price),
      gender: isProduct ? 'unisex' : form.gender,
      priceMax: !isProduct && form.priceMax !== '' ? Number(form.priceMax) : null,
      gst: Number(form.gst),
      hsn: form.hsn.trim(),
      active: form.active,
      ...(isProduct && {
        mrp: form.mrp ? Number(form.mrp) : Number(form.price),
        sku: form.sku.trim(),
        barcode: form.barcode.trim(),
        unit: form.unit || 'pc',
      }),
    }
    if (isProduct) item.stock = Object.fromEntries(stores.map((s) => [s.id, Number(stock[s.id])]))
    setBusy(true)
    setServerError('')
    const err = await onSave(item, editingId)
    setBusy(false)
    if (err) setServerError(err)
  }

  return (
    <div className="item-form">
      <div className="modal-head">
        <button className="btn ghost sm" onClick={onCancel}><ArrowLeft size={16} /> Back to list</button>
        <h2>{editingId ? 'Edit item' : isProduct ? 'New product' : 'New service'}</h2>
        <span />
      </div>

      {!editingId && (
        <div className="segmented">
          {TABS.map((t) => (
            <button key={t.id} className={form.type === t.id ? 'active' : ''} onClick={() => setForm({ ...emptyItem(t.id), name: form.name, category: '' })}>
              {t.label}
            </button>
          ))}
        </div>
      )}

      <div className="form-grid">
        <label className="span-2">
          <div className="field-label">Name *</div>
          <input className="text-input" autoFocus value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder={isProduct ? "e.g. L'Oreal Shampoo 250ml" : 'e.g. Haircut - Kids'} />
          {showErr('name')}
        </label>
        <label>
          <div className="field-label">Category *</div>
          <input className="text-input" list="item-categories" value={form.category} onChange={(e) => set({ category: e.target.value })} placeholder="Pick or type a new one" />
          <datalist id="item-categories">
            {categories.map((c) => <option key={c} value={c} />)}
          </datalist>
          {showErr('category')}
        </label>
        {!isProduct && (
          <label>
            <div className="field-label">For</div>
            <select className="text-input" value={form.gender} onChange={(e) => set({ gender: e.target.value })}>
              {GENDER_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        )}
        <label>
          <div className="field-label">{isProduct ? 'Selling price *' : 'Price *'}</div>
          <div className="amount-input"><span>₹</span><input type="number" min="0" value={form.price} onChange={(e) => set({ price: e.target.value })} /></div>
          {showErr('price')}
        </label>
        {!isProduct && (
          <label>
            <div className="field-label">Price up to (only for a range)</div>
            <div className="amount-input"><span>₹</span><input type="number" min="0" value={form.priceMax} onChange={(e) => set({ priceMax: e.target.value })} placeholder="Leave empty for a fixed price" /></div>
            {showErr('priceMax')}
          </label>
        )}
        {isProduct && (
          <label>
            <div className="field-label">MRP</div>
            <div className="amount-input"><span>₹</span><input type="number" min="0" value={form.mrp} onChange={(e) => set({ mrp: e.target.value })} placeholder="Same as price" /></div>
            {showErr('mrp')}
          </label>
        )}
        <label>
          <div className="field-label">GST rate</div>
          <select className="text-input" value={form.gst} onChange={(e) => set({ gst: Number(e.target.value) })}>
            {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
          </select>
        </label>
        <label>
          <div className="field-label">{isProduct ? 'HSN code' : 'SAC code'}</div>
          <input className="text-input" value={form.hsn} onChange={(e) => set({ hsn: e.target.value })} placeholder={isProduct ? 'e.g. 3305' : 'e.g. 999721'} />
          {showErr('hsn')}
        </label>
        {isProduct && (
          <>
            <label>
              <div className="field-label">SKU</div>
              <input className="text-input" value={form.sku} onChange={(e) => set({ sku: e.target.value })} placeholder="e.g. LOR-SH-250" />
              {showErr('sku')}
            </label>
            <label>
              <div className="field-label">Barcode</div>
              <input className="text-input" value={form.barcode} onChange={(e) => set({ barcode: e.target.value })} placeholder="Scan or type" />
              {showErr('barcode')}
            </label>
          </>
        )}
      </div>

      {isProduct && (
        <div className="stock-box">
          <div className="field-label">Stock in hand</div>
          <div className="stock-grid">
            {stores.map((s) => (
              <label key={s.id}>
                <span>{s.name}</span>
                <input className="text-input" type="number" min="0" value={stock[s.id]} onChange={(e) => setStock({ ...stock, [s.id]: e.target.value })} />
                {touched && stockErrors[s.id] && <div className="field-error">{stockErrors[s.id]}</div>}
              </label>
            ))}
          </div>
        </div>
      )}

      <label className="toggle-row">
        <div>
          <div className="toggle-label">Show in billing</div>
          <div className="hint">Turn off to hide an item you no longer sell. Old bills are not affected.</div>
        </div>
        <input type="checkbox" className="switch" checked={form.active} onChange={(e) => set({ active: e.target.checked })} />
      </label>

      <div className="hint">
        Price changes apply to new bills only. Bills already saved keep the price they were billed at.
      </div>

      {serverError && <div className="error">{serverError}</div>}

      <div className="form-actions">
        <button className="btn outline lg" onClick={onCancel}>Cancel</button>
        <button className="btn primary lg grow" disabled={busy} onClick={save}>{editingId ? 'Save changes' : 'Add item'}</button>
      </div>
    </div>
  )
}

export default function ItemsManager({ stores, onChanged, onClose }) {
  const [items, setItems] = useState([])
  const [loadError, setLoadError] = useState('')
  const [tab, setTab] = useState('service')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(null) // item being edited, or a new empty item
  const [flash, setFlash] = useState('')
  const [audience, setAudience] = useState('all') // services: all | men | women

  const categories = useMemo(() => [...new Set(items.map((i) => i.category))].sort(), [items])
  const q = query.trim().toLowerCase()
  const list = items
    .filter((i) => i.type === tab)
    .filter((i) => tab !== 'service' || audience === 'all' || i.gender === audience || i.gender === 'unisex')
    .filter((i) => !q || i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q) || (i.sku || '').toLowerCase().includes(q) || (i.barcode || '').includes(q))
    .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name) || a.price - b.price)

  const load = useCallback(() => {
    api('/api/items')
      .then((d) => setItems(d.items))
      .catch((e) => setLoadError(e.message))
  }, [])
  useEffect(load, [load])

  // Returns an error message, or nothing when saved
  const save = async (item, id) => {
    try {
      if (id) await api(`/api/items/${id}`, { method: 'PATCH', body: item })
      else await api('/api/items', { method: 'POST', body: item })
    } catch (e) {
      return e.message
    }
    setFlash(`${item.name} ${id ? 'updated' : 'added'}`)
    setTimeout(() => setFlash(''), 2500)
    setTab(item.type)
    setEditing(null)
    load()
    onChanged()
  }

  const toggleActive = async (i) => {
    try {
      await api(`/api/items/${i.id}`, { method: 'PATCH', body: { active: i.active === false } })
      load()
      onChanged()
    } catch (e) {
      setLoadError(e.message)
    }
  }

  return (
    <div className="overlay">
      <div className="modal items-modal">
        {editing ? (
          <ItemForm
            initial={editing}
            items={items}
            stores={stores}
            categories={categories.filter((c) => items.some((i) => i.category === c && i.type === editing.type))}
            onSave={save}
            onCancel={() => setEditing(null)}
          />
        ) : (
          <>
            <div className="modal-head">
              <div>
                <h2>Services & products</h2>
                <div className="hint">Add new items or change names, prices and stock</div>
              </div>
              <div className="head-actions">
                <button className="btn primary" onClick={() => setEditing(emptyItem(tab, audience === 'women' ? 'women' : 'men'))}>
                  {tab === 'product' ? <PackagePlus size={16} /> : <Plus size={16} />} Add {tab === 'product' ? 'product' : 'service'}
                </button>
                <button className="icon-btn" onClick={onClose}><X size={18} /></button>
              </div>
            </div>

            {flash && <div className="status ok">{flash}</div>}
            {loadError && <div className="error">{loadError}</div>}

            <div className="items-toolbar">
              <div className="segmented">
                {TABS.map(({ id, label, icon: Icon }) => (
                  <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
                    <Icon size={14} /> {label} ({items.filter((i) => i.type === id).length})
                  </button>
                ))}
              </div>
              {tab === 'service' && (
                <div className="segmented">
                  {[['all', 'All'], ['men', 'Men'], ['women', 'Women']].map(([id, label]) => (
                    <button key={id} className={audience === id ? 'active' : ''} onClick={() => setAudience(id)}>{label}</button>
                  ))}
                </div>
              )}
              <div className="items-search">
                <Search size={16} />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, category, SKU or barcode" />
              </div>
            </div>

            <div className="items-table-wrap">
              <table className="items-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Category</th>
                    {tab === 'service' && <th>For</th>}
                    <th className="num">Price</th>
                    {tab === 'product' && <th className="num">MRP</th>}
                    <th className="num">GST</th>
                    {tab === 'product' && stores.map((s) => <th key={s.id} className="num">{s.name}</th>)}
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {list.map((i) => (
                    <tr key={i.id} className={i.active === false ? 'inactive' : ''}>
                      <td>
                        <div className="item-cell">
                          <CategoryIcon category={i.category} size={28} />
                          <div>
                            <div className="item-name">{i.name}</div>
                            {(i.sku || i.barcode) && <div className="hint">{[i.sku, i.barcode].filter(Boolean).join(' · ')}</div>}
                          </div>
                        </div>
                      </td>
                      <td>{i.category}</td>
                      {tab === 'service' && <td>{genderName(i.gender)}</td>}
                      <td className="num">{priceLabel(i) || inr(i.price)}</td>
                      {tab === 'product' && <td className="num muted">{inr(i.mrp || i.price)}</td>}
                      <td className="num">{i.gst}%</td>
                      {tab === 'product' &&
                        stores.map((s) => {
                          const n = i.stock?.[s.id] ?? 0
                          return <td key={s.id} className={'num' + (n <= 0 ? ' out' : n <= 5 ? ' low' : '')}>{n}</td>
                        })}
                      <td>
                        <span className={'pill ' + (i.active === false ? 'off' : 'on')}>{i.active === false ? 'Hidden' : 'Active'}</span>
                      </td>
                      <td>
                        <div className="row-actions">
                          <button className="icon-btn" title={i.active === false ? 'Show in billing' : 'Hide from billing'} onClick={() => toggleActive(i)}>
                            {i.active === false ? <Eye size={16} /> : <EyeOff size={16} />}
                          </button>
                          <button className="btn soft sm" onClick={() => setEditing(i)}><Pencil size={14} /> Edit</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {list.length === 0 && (
                    <tr>
                      <td colSpan={9} className="empty-row">No items found</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
