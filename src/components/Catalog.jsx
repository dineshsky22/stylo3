import { useMemo, useState } from 'react'
import { CheckCircle2, PackageSearch, Plus, ScanBarcode, Scissors, ShoppingBag, XCircle } from 'lucide-react'
import { inr, priceLabel } from '@/lib/billing'
import CategoryIcon from './CategoryIcon'

const TABS = [
  { id: 'service', label: 'Services', icon: Scissors },
  { id: 'product', label: 'Retail Products', icon: ShoppingBag },
]

const AUDIENCES = [
  { id: 'men', label: 'Men' },
  { id: 'women', label: 'Women' },
]

// Services are shown for men or women; unisex services appear in both
const forAudience = (item, audience) => item.type !== 'service' || item.gender === 'unisex' || item.gender === audience

export default function Catalog({ items: catalogItems, stock, cartQty, onAdd, audience, onAudienceChange }) {
  const [tab, setTab] = useState('service')
  const [category, setCategory] = useState('All')
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState(null)

  const visible = useMemo(() => catalogItems.filter((i) => i.type === tab && forAudience(i, audience)), [catalogItems, tab, audience])
  const categories = useMemo(() => ['All', ...new Set(visible.map((i) => i.category))], [visible])
  const activeCategory = categories.includes(category) ? category : 'All'

  // Typing a search looks through both men's and women's services
  const q = query.trim().toLowerCase()
  const matches = (i) => i.name.toLowerCase().includes(q) || (i.sku || '').toLowerCase().includes(q) || (i.barcode || '').includes(q)
  const items = q
    ? catalogItems.filter((i) => i.type === tab && matches(i))
    : visible.filter((i) => activeCategory === 'All' || i.category === activeCategory)

  const flash = (type, text) => {
    setNotice({ type, text })
    setTimeout(() => setNotice(null), 2500)
  }

  const add = (item) => {
    const err = onAdd(item)
    if (err) flash('error', err)
    return !err
  }

  // Barcode scanners type the code and press Enter
  const onSearchKey = (e) => {
    if (e.key === 'Escape') return setQuery('')
    if (e.key !== 'Enter' || !q) return
    const exact = catalogItems.find((i) => i.barcode === q || (i.sku || '').toLowerCase() === q)
    const target = exact || (items.length === 1 ? items[0] : null)
    if (!target) return flash('error', `No item found for "${query.trim()}"`)
    if (add(target)) {
      flash('success', `Added ${target.name}`)
      setQuery('')
    }
  }

  const switchTab = (t) => {
    setTab(t)
    setCategory('All')
  }

  return (
    <section className="catalog panel">
      <div className="catalog-top">
        <div className="search-wrap">
          <ScanBarcode size={18} className="search-icon" />
          <input
            id="catalog-search"
            className="search"
            autoFocus
            placeholder="Search item, SKU or scan barcode"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKey}
          />
          <kbd>F2</kbd>
        </div>

        <div className="tabs">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} className={tab === id ? 'active' : ''} onClick={() => switchTab(id)}>
              <Icon size={16} /> {label}
              <span className="tab-count">{catalogItems.filter((i) => i.type === id && forAudience(i, audience)).length}</span>
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className={`notice ${notice.type}`}>
          {notice.type === 'success' ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
          {notice.text}
        </div>
      )}

      <div className="chips">
        {tab === 'service' && (
          <div className="segmented audience" title="Bill gender changes this automatically">
            {AUDIENCES.map((a) => (
              <button key={a.id} className={audience === a.id ? 'active' : ''} onClick={() => onAudienceChange(a.id)}>
                {a.label}
              </button>
            ))}
          </div>
        )}
        {categories.map((c) => (
          <button key={c} className={'chip' + (c === activeCategory ? ' active' : '')} onClick={() => setCategory(c)}>
            {c !== 'All' && <CategoryIcon category={c} size={20} />}
            {c}
          </button>
        ))}
      </div>

      <div className="grid">
        {items.map((item) => {
          const qty = stock[item.id] ?? 0
          const out = item.type === 'product' && qty <= 0
          const inCart = cartQty[item.id] || 0
          return (
            <button
              key={item.id}
              className={'card' + (inCart ? ' in-cart' : '')}
              disabled={out}
              onClick={() => add(item)}
            >
              <div className="card-head">
                <CategoryIcon category={item.category} />
                {inCart > 0 ? <span className="cart-badge">{inCart}</span> : <span className="add-hint"><Plus size={16} /></span>}
              </div>
              <div className="card-name">{item.name}</div>
              {q && item.type === 'service' && <div className="card-sku">{item.gender === 'unisex' ? 'Unisex' : item.gender === 'men' ? 'Men' : 'Women'}</div>}
              {item.sku && <div className="card-sku">{item.sku}</div>}
              <div className="card-foot">
                <div>
                  <span className="card-price">{priceLabel(item) || inr(item.price)}</span>
                  {item.mrp > item.price && <span className="mrp">{inr(item.mrp)}</span>}
                </div>
                {item.type === 'product' && (
                  <span className={'stock' + (out ? ' out' : qty <= 5 ? ' low' : '')}>
                    {out ? 'Out of stock' : `${qty} left`}
                  </span>
                )}
              </div>
            </button>
          )
        })}
        {items.length === 0 && (
          <div className="empty">
            <PackageSearch size={40} strokeWidth={1.5} />
            <div>No items match your search</div>
          </div>
        )}
      </div>

      <div className="shortcuts">
        <span><kbd>F2</kbd> Search</span>
        <span><kbd>Enter</kbd> Add scanned item</span>
        <span><kbd>F9</kbd> Pay</span>
        <span><kbd>Esc</kbd> Close</span>
      </div>
    </section>
  )
}
