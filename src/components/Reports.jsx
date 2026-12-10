import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  IdCard,
  IndianRupee,
  Info,
  Package,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Scissors,
  TrendingUp,
  X,
} from 'lucide-react'
import { PAYMENT_MODES } from '@/lib/constants'
import { api } from '@/lib/client-api'
import { inr } from '@/lib/billing'
import { bucketKey, periodRange, previousRange, shiftAnchor, startOfDay } from '@/lib/reports'
import CategoryIcon from './CategoryIcon'
import BillsList from './BillsList'
import BillDetailModal from './BillDetailModal'

const PERIODS = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
  { id: 'custom', label: 'Date range' },
]

// Validated pair (light surface): men / women
const GENDER_COLOR = { male: '#2f5d9e', female: '#c0567a' }

const modeName = (id) => PAYMENT_MODES.find((m) => m.id === id)?.name || id
const isoDate = (d) => {
  const x = new Date(d)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}
const compact = (n) =>
  n >= 10000000 ? `₹${(n / 10000000).toFixed(1)}Cr` : n >= 100000 ? `₹${(n / 100000).toFixed(1)}L` : n >= 1000 ? `₹${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : `₹${Math.round(n)}`
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0)

// "Nice" axis maximum and three gridlines
function niceMax(v) {
  if (v <= 0) return 1000
  const p = 10 ** Math.floor(Math.log10(v))
  const n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p
}

function Tooltip({ tip }) {
  if (!tip) return null
  return (
    <div className="chart-tip" style={{ left: tip.x, top: tip.y }}>
      {tip.title && <div className="tip-title">{tip.title}</div>}
      {tip.rows.map(([k, v]) => (
        <div key={k} className="tip-row"><span>{k}</span><b>{v}</b></div>
      ))}
    </div>
  )
}

function Kpi({ icon: Icon, label, value, sub, delta }) {
  return (
    <div className="kpi">
      <div className="kpi-head"><Icon size={16} /> {label}</div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-sub">
        {delta !== undefined && delta !== null && (
          <span className={'delta ' + (delta >= 0 ? 'up' : 'down')}>
            {delta >= 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
            {Math.abs(delta)}%
          </span>
        )}
        {sub}
      </div>
    </div>
  )
}

function TrendChart({ data, onTip }) {
  const max = niceMax(Math.max(...data.map((d) => d.amount), 0))
  const ticks = [max, max / 2, 0]
  const dense = data.length > 16
  return (
    <div className="trend">
      <div className="trend-axis">
        {ticks.map((t) => <span key={t}>{compact(t)}</span>)}
      </div>
      <div className="trend-plot">
        <div className="trend-grid">{ticks.map((t) => <i key={t} />)}</div>
        <div className="trend-bars">
          {data.map((d, i) => (
            <div
              key={i}
              className="trend-col"
              onMouseMove={(e) => onTip({ x: e.clientX, y: e.clientY, title: d.long, rows: [['Sales', inr(d.amount)], ['Bills', d.bills]] })}
              onMouseLeave={() => onTip(null)}
            >
              <div className="trend-bar" style={{ height: `${(d.amount / max) * 100}%` }} />
              <span className={'trend-label' + (dense && i % 2 ? ' skip' : '')}>{d.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function HBars({ rows, total, onTip, renderName, extra, compact }) {
  const max = Math.max(...rows.map((r) => r.amount), 1)
  return (
    <div className={"hbars" + (compact ? " compact" : "")}>
      {rows.map((r) => (
        <div
          key={r.key}
          className="hbar-row"
          onMouseMove={(e) => onTip({ x: e.clientX, y: e.clientY, title: r.name, rows: [['Sales', inr(r.amount)], ['Share', `${pct(r.amount, total)}%`], ...(extra ? extra(r) : [])] })}
          onMouseLeave={() => onTip(null)}
        >
          <div className="hbar-name">{renderName ? renderName(r) : r.name}</div>
          <div className="hbar-track"><div className="hbar-fill" style={{ width: `${(r.amount / max) * 100}%` }} /></div>
          <div className="hbar-value">{inr(r.amount)}</div>
          <div className="hbar-pct">{pct(r.amount, total)}%</div>
        </div>
      ))}
    </div>
  )
}

// canChange: admin (edit and cancel bills). lockedStore: a manager who only sees one store.
export default function Reports({ stores, business, devices, canChange = true, lockedStore = null, onEditBill }) {
  const [period, setPeriod] = useState('day')
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()))
  const [custom, setCustom] = useState(() => {
    const to = startOfDay(new Date())
    return { from: new Date(to.getFullYear(), to.getMonth(), 1), to }
  })
  const [store, setStore] = useState(lockedStore || 'all')
  const [today] = useState(() => startOfDay(new Date()))
  const [tip, setTip] = useState(null)
  const [result, setResult] = useState({ key: null, data: null, error: '' })
  const [openBill, setOpenBill] = useState(null)
  const [showBills, setShowBills] = useState(false)

  const range = useMemo(() => periodRange(period, anchor, custom), [period, anchor, custom])

  // Query for the selected period; also identifies which result is on screen
  const query = useMemo(() => {
    const prevRange = previousRange(period, anchor, custom)
    return new URLSearchParams({
      from: range.from.toISOString(),
      to: range.to.toISOString(),
      prevFrom: prevRange.from.toISOString(),
      prevTo: prevRange.to.toISOString(),
      unit: range.unit,
      ...(store !== 'all' ? { storeId: store } : {}),
    }).toString()
  }, [range, period, anchor, custom, store])

  // Totals are worked out by the server from real bills. Refreshed every 30 seconds while open.
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let cancelled = false
    api(`/api/reports?${query}`)
      .then((d) => !cancelled && setResult({ key: query, data: d, error: '', at: new Date() }))
      .catch((e) => !cancelled && setResult((r) => ({ ...r, key: query, error: e.message })))
    return () => {
      cancelled = true
    }
  }, [query, tick])
  useEffect(() => {
    const refresh = () => document.visibilityState === 'visible' && setTick((t) => t + 1)
    const timer = setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  const loading = result.key !== query
  const error = result.error

  const empty = { cancelled: { count: 0, amount: 0 }, sales: 0, bills: 0, avg: 0, services: 0, products: 0, gst: 0, returns: 0, returnCount: 0, net: 0, prev: { sales: 0, bills: 0 }, gender: { male: { amount: 0, bills: 0 }, female: { amount: 0, bills: 0 }, unknown: { amount: 0, bills: 0 } }, categories: [], products_: [], payments: [], trend: {} }
  const base = result.data || empty
  const data = {
    ...base,
    trend: range.buckets.map((b) => ({ ...b, ...(base.trend[bucketKey(b.start, range.unit)] || { amount: 0, bills: 0 }) })),
  }
  const prev = base.prev
  const storeName = store === 'all' ? 'All stores' : stores.find((s) => s.id === store)?.name

  const delta = (a, b) => (b ? Math.round(((a - b) / b) * 100) : null)
  const atLatest = period !== 'custom' && shiftAnchor(period, anchor, 1) > today
  const { male, female, unknown } = data.gender
  const genderTotal = male.amount + female.amount

  // Excel file of what is on screen, plus every bill and bill item in the period
  const [xlsBusy, setXlsBusy] = useState(false)
  const downloadExcel = async () => {
    setXlsBusy(true)
    try {
      const billsQuery = new URLSearchParams({ from: range.from.toISOString(), to: range.to.toISOString(), status: 'all', detail: '1', ...(store !== 'all' ? { storeId: store } : {}) })
      const [bills, { downloadReportExcel }] = await Promise.all([api(`/api/bills/list?${billsQuery}`), import('@/lib/report-excel')])
      await downloadReportExcel({ data, range, storeName, business, bills })
    } catch (e) {
      setResult((r) => ({ ...r, error: `Could not make the Excel file: ${e.message}` }))
    } finally {
      setXlsBusy(false)
    }
  }

  return (
    <div className="reports">
      <div className="report-filters">
        <div className="segmented">
          {PERIODS.map((p) => (
            <button key={p.id} className={period === p.id ? 'active' : ''} onClick={() => setPeriod(p.id)}>{p.label}</button>
          ))}
        </div>

        {period === 'custom' ? (
          <div className="date-range">
            <label>
              <span>From</span>
              <input type="date" value={isoDate(custom.from)} max={isoDate(custom.to)} onChange={(e) => e.target.value && setCustom({ ...custom, from: new Date(e.target.value + 'T00:00') })} />
            </label>
            <label>
              <span>To</span>
              <input type="date" value={isoDate(custom.to)} min={isoDate(custom.from)} max={isoDate(today)} onChange={(e) => e.target.value && setCustom({ ...custom, to: new Date(e.target.value + 'T00:00') })} />
            </label>
          </div>
        ) : (
          <div className="period-nav">
            <button className="icon-btn" onClick={() => setAnchor(shiftAnchor(period, anchor, -1))} title="Previous"><ChevronLeft size={18} /></button>
            {period === 'day' ? (
              <div className="date-range">
                <label>
                  <span>From</span>
                  <input type="date" value={isoDate(anchor)} max={isoDate(today)} onChange={(e) => e.target.value && setAnchor(new Date(e.target.value + 'T00:00'))} />
                </label>
                <label>
                  <span>To</span>
                  {/* Picking a different end date turns this into a date range */}
                  <input
                    type="date"
                    value={isoDate(anchor)}
                    min={isoDate(anchor)}
                    max={isoDate(today)}
                    onChange={(e) => {
                      if (!e.target.value || e.target.value === isoDate(anchor)) return
                      setCustom({ from: anchor, to: new Date(e.target.value + 'T00:00') })
                      setPeriod('custom')
                    }}
                  />
                </label>
              </div>
            ) : (
              <span className="period-label">{range.label}</span>
            )}
            <button className="icon-btn" disabled={atLatest} onClick={() => setAnchor(shiftAnchor(period, anchor, 1))} title="Next"><ChevronRight size={18} /></button>
            {anchor.getTime() !== today.getTime() && (
              <button className="btn ghost sm" onClick={() => setAnchor(today)}>Today</button>
            )}
          </div>
        )}

        <select className="text-input store-filter" value={store} disabled={!!lockedStore} onChange={(e) => setStore(e.target.value)}>
          {!lockedStore && <option value="all">All stores</option>}
          {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>

        <button className="btn soft sm view-bills" onClick={() => setShowBills(true)} title={canChange ? 'See every bill in this period; open one to print, edit or cancel it' : 'See every bill in this period'}>
          <ReceiptText size={14} /> View Bills
          {!loading && <span className="count-badge">{data.bills + (data.cancelled?.count || 0)}</span>}
        </button>

        <button className="btn ghost sm" onClick={() => setTick((t) => t + 1)} title="Refresh now">
          <RefreshCw size={14} /> {result.at ? `Updated ${result.at.toLocaleTimeString('en-IN', { timeStyle: 'short' })}` : 'Refresh'}
        </button>
        <button className="btn outline sm" onClick={downloadExcel} disabled={loading || xlsBusy}>
          <Download size={14} /> {xlsBusy ? 'Preparing…' : 'Download Excel'}
        </button>
      </div>

      {error && (
        <div className="report-banner">
          <Info size={16} />
          <span>{error}</span>
        </div>
      )}

      <div className={'kpis' + (loading ? ' loading' : '')}>
        <Kpi icon={IndianRupee} label="Total sales" value={inr(data.sales)} delta={delta(data.sales, prev.sales)} sub="vs previous period" />
        <Kpi
          icon={ReceiptText}
          label="Bills"
          value={data.bills}
          delta={delta(data.bills, prev.bills)}
          sub={`Avg bill ${inr(data.avg)}${data.cancelled?.count ? ` · ${data.cancelled.count} cancelled` : ''}`}
        />
        <Kpi icon={Scissors} label="Services" value={inr(data.services)} sub={`${pct(data.services, data.services + data.products)}% of sales`} />
        <Kpi icon={Package} label="Retail products" value={inr(data.products)} sub={`${pct(data.products, data.services + data.products)}% of sales`} />
        <Kpi icon={RotateCcw} label="Returns" value={inr(data.returns)} sub={`${data.returnCount} credit notes · Net ${inr(data.net)}`} />
      </div>

      <div className="report-row">
        <section className="report-card grow-2">
          <div className="card-title">
            <h3><TrendingUp size={16} /> Sales trend</h3>
            <span className="hint">{range.label} · by {range.unit}</span>
          </div>
          {data.bills ? <TrendChart data={data.trend} onTip={setTip} /> : <div className="no-data">No sales in this period</div>}
        </section>

        <section className="report-card">
          <div className="card-title">
            <h3>Men vs Women</h3>
            <span className="hint">Sales by customer</span>
          </div>
          {genderTotal > 0 ? (
            <>
              <div className="split-bar">
                {[['male', male], ['female', female]].map(([k, g]) =>
                  g.amount > 0 ? (
                    <div
                      key={k}
                      style={{ flexGrow: g.amount, background: GENDER_COLOR[k] }}
                      onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, title: k === 'male' ? 'Men' : 'Women', rows: [['Sales', inr(g.amount)], ['Share', `${pct(g.amount, genderTotal)}%`], ['Bills', g.bills]] })}
                      onMouseLeave={() => setTip(null)}
                    />
                  ) : null,
                )}
              </div>
              <div className="gender-legend">
                {[['male', 'Men', male], ['female', 'Women', female]].map(([k, name, g]) => (
                  <div key={k} className="gender-item">
                    <div className="gender-name"><i style={{ background: GENDER_COLOR[k] }} /> {name} <span className="muted">{pct(g.amount, genderTotal)}%</span></div>
                    <div className="gender-amount">{inr(g.amount)}</div>
                    <div className="hint">{g.bills} bills · avg {inr(g.bills ? g.amount / g.bills : 0)}</div>
                  </div>
                ))}
              </div>
              {unknown.bills > 0 && <div className="hint">{unknown.bills} older bills without gender ({inr(unknown.amount)}) are not counted here.</div>}
            </>
          ) : (
            <div className="no-data">No sales in this period</div>
          )}
        </section>
      </div>

      <div className="report-row">
        <section className="report-card grow-2">
          <div className="card-title">
            <h3>Sales by category</h3>
            <span className="hint">Services and retail products</span>
          </div>
          {data.categories.length ? (
            <HBars
              rows={data.categories.map((c) => ({ ...c, key: `${c.type}-${c.name}` }))}
              total={data.services + data.products}
              onTip={setTip}
              extra={(r) => [[r.type === 'product' ? 'Units sold' : 'Services done', r.qty]]}
              renderName={(r) => (
                <>
                  <CategoryIcon category={r.name} size={22} />
                  <span>{r.name}</span>
                  {r.type === 'product' && <span className="type-tag">Retail</span>}
                </>
              )}
            />
          ) : (
            <div className="no-data">No sales in this period</div>
          )}
        </section>

        <section className="report-card">
          <div className="card-title">
            <h3>Payment modes</h3>
            <span className="hint">Money received</span>
          </div>
          {data.payments.length ? (
            <HBars
              rows={data.payments.map((p) => ({ ...p, key: p.mode, name: modeName(p.mode) }))}
              total={data.payments.reduce((s, p) => s + p.amount, 0)}
              onTip={setTip}
              compact
            />
          ) : (
            <div className="no-data">No payments in this period</div>
          )}
          <div className="gst-line">
            <span>GST collected (CGST + SGST)</span>
            <b>{inr(data.gst)}</b>
          </div>
        </section>
      </div>

      {data.memberships && (
        <section className="report-card">
          <div className="card-title">
            <h3><IdCard size={16} /> Membership cards</h3>
            <span className="hint">Card money is received when the card is sold; bills paid by card show as &quot;Membership&quot; in payment modes</span>
          </div>
          <div className="mreport">
            <div><span className="hint">Cards sold</span><b>{data.memberships.sold}</b></div>
            <div><span className="hint">Money received for cards</span><b>{inr(data.memberships.received)}</b></div>
            <div><span className="hint">Card value given</span><b>{inr(data.memberships.cardValue)}</b></div>
            <div><span className="hint">Used on bills (this period)</span><b>{inr(data.payments.find((p) => p.mode === 'membership')?.amount || 0)}</b></div>
            <div><span className="hint">Balance left on all active cards</span><b>{inr(data.memberships.balanceLeft)}</b><span className="hint">{data.memberships.activeCards} cards</span></div>
          </div>
        </section>
      )}

      <section className="report-card">
        <div className="card-title">
          <h3><Package size={16} /> Retail product sales</h3>
          <span className="hint">{data.products_.length} products sold · {inr(data.products)}</span>
        </div>
        {data.products_.length ? (
          <table className="items-table report-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Category</th>
                <th className="num">Units sold</th>
                <th className="num">Sales</th>
                <th>Share</th>
              </tr>
            </thead>
            <tbody>
              {data.products_.map((p) => (
                <tr key={p.id}>
                  <td className="item-name">{p.name}</td>
                  <td>{p.category}</td>
                  <td className="num">{p.qty}</td>
                  <td className="num">{inr(p.amount)}</td>
                  <td className="share-cell">
                    <div className="hbar-track"><div className="hbar-fill" style={{ width: `${pct(p.amount, data.products_[0].amount)}%` }} /></div>
                    <span>{pct(p.amount, data.products)}%</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="no-data">No retail products sold in this period</div>
        )}
      </section>

      {showBills && (
        <div className="overlay" onClick={() => setShowBills(false)}>
          <div className="modal bills-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h2>Bills</h2>
                <div className="hint">{range.label} · {storeName} · {canChange ? 'click a bill to view, print, edit or cancel it' : 'click a bill to view or print it'}</div>
              </div>
              <button className="icon-btn" onClick={() => setShowBills(false)}><X size={18} /></button>
            </div>
            <BillsList range={range} store={store} storeName={storeName} business={business} tick={tick} onOpen={setOpenBill} />
          </div>
        </div>
      )}

      <Tooltip tip={tip} />

      {openBill && (
        <BillDetailModal
          billNo={openBill}
          business={business}
          devices={devices}
          canChange={canChange}
          onEdit={(bill) => {
            setOpenBill(null)
            setShowBills(false)
            onEditBill(bill)
          }}
          onChanged={() => setTick((t) => t + 1)}
          onClose={() => setOpenBill(null)}
        />
      )}
    </div>
  )
}
