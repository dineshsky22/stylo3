import { useEffect, useMemo, useState } from 'react'
import { Download, Search } from 'lucide-react'
import { PAYMENT_MODES } from '@/lib/constants'
import { inr } from '@/lib/billing'
import { api } from '@/lib/client-api'

const STATUSES = [
  { id: 'all', label: 'All' },
  { id: 'edited', label: 'Edited' },
  { id: 'cancelled', label: 'Cancelled' },
]
const modeName = (id) => PAYMENT_MODES.find((m) => m.id === id)?.name || id
const time = (d) => new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' })

// Reports > View bills: every bill in the selected period. Click one to open it.
export default function BillsList({ range, store, storeName, business, tick, onOpen }) {
  const [status, setStatus] = useState('all')
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [result, setResult] = useState({ key: null, data: null, error: '' })

  // Search after typing stops for a moment
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300)
    return () => clearTimeout(t)
  }, [text])

  const query = useMemo(
    () =>
      new URLSearchParams({
        from: range.from.toISOString(),
        to: range.to.toISOString(),
        status,
        ...(q ? { q } : {}),
        ...(store !== 'all' ? { storeId: store } : {}),
      }).toString(),
    [range, store, status, q],
  )

  useEffect(() => {
    let off = false
    api(`/api/bills/list?${query}`)
      .then((d) => !off && setResult({ key: query, data: d, error: '' }))
      .catch((e) => !off && setResult({ key: query, data: null, error: e.message }))
    return () => {
      off = true
    }
  }, [query, tick])

  const data = result.data
  const loading = result.key !== query

  // One Excel file with every bill in the list (same period, store, filter and search), items and payments included
  const [xls, setXls] = useState({ busy: false, error: '' })
  const download = async () => {
    setXls({ busy: true, error: '' })
    try {
      const [bills, { downloadBillsExcel }] = await Promise.all([api(`/api/bills/list?${query}&detail=1`), import('@/lib/report-excel')])
      const filterLabel = [status !== 'all' && STATUSES.find((x) => x.id === status)?.label, q && `"${q}"`].filter(Boolean).join(' · ')
      await downloadBillsExcel({ bills, range, storeName, business, filterLabel })
      setXls({ busy: false, error: '' })
    } catch (e) {
      setXls({ busy: false, error: `Could not make the Excel file: ${e.message}` })
    }
  }

  return (
    <div className="bills-panel" id="bills-list">
      <div className="bills-bar">
        <div className="segmented">
          {STATUSES.map((s) => (
            <button key={s.id} className={status === s.id ? 'active' : ''} onClick={() => setStatus(s.id)}>{s.label}</button>
          ))}
        </div>
        <div className="access-search">
          <Search size={16} />
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Bill number, customer name or mobile" />
        </div>
        <span className="hint">
          {data ? `${data.count} ${data.count === 1 ? 'bill' : 'bills'}${data.count > data.limit ? ` · latest ${data.limit} shown` : ''}` : ''}
        </span>
        <button className="btn primary sm" onClick={download} disabled={xls.busy || !data?.bills.length} title="Download all these bills as an Excel file">
          <Download size={14} /> {xls.busy ? 'Preparing…' : 'Download'}
        </button>
      </div>

      {result.error && <div className="error">{result.error}</div>}
      {xls.error && <div className="error">{xls.error}</div>}

      <div className={'bills-table-wrap' + (loading ? ' loading' : '')}>
        <table className="items-table report-table bills-table">
          <thead>
            <tr>
              <th>Bill no</th>
              <th>Date</th>
              <th>Store</th>
              <th>Customer</th>
              <th className="num">Items</th>
              <th>Paid by</th>
              <th>Billed by</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {data?.bills.map((b) => (
              <tr key={b.billNo} className={'clickable' + (b.status === 'cancelled' ? ' cancelled' : '')} onClick={() => onOpen(b.billNo)}>
                <td className="item-name">
                  {b.billNo}
                  {b.status === 'cancelled' && <span className="bill-tag cancelled">Cancelled</span>}
                  {b.status !== 'cancelled' && b.edited && <span className="bill-tag edited">Edited</span>}
                  {b.returned && <span className="bill-tag returned">Returned</span>}
                </td>
                <td>{time(b.date)}</td>
                <td>{b.store}</td>
                <td>
                  {b.customer || <span className="muted">Walk-in</span>}
                  <span className="muted"> · {b.gender === 'female' ? 'F' : 'M'}</span>
                  {b.phone && <div className="hint">{b.phone}</div>}
                </td>
                <td className="num">{b.items}</td>
                <td>{b.modes.map(modeName).join(', ')}</td>
                <td>{b.cashier}</td>
                <td className="num">{inr(b.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.bills.length === 0 && <div className="no-data">No bills found</div>}
      </div>
    </div>
  )
}
