import { BarChart3, ClipboardList, IdCard, MapPin, PauseCircle, Printer, ReceiptText, RotateCcw } from 'lucide-react'
import ProfileMenu from '@/components/ProfileMenu'

const PRINTER_TITLE = {
  system: 'Printing through the Windows printer',
  connected: 'Receipt printer connected',
  disconnected: 'Receipt printer not connected',
}

export default function Header({
  user,
  onLogout,
  view,
  onViewChange,
  stores,
  storeId,
  onStoreChange,
  storeLocked,
  heldCount,
  onShowHeld,
  onShowReturn,
  onShowMembership,
  onShowDevices,
  onShowItems,
  onShowSettings,
  printerState,
}) {
  const canReports = user.role === 'admin' || user.role === 'manager'
  const billing = view === 'billing'

  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark" aria-label="Stylo 3 Unisex Salon">
          <span className="brand-word">STYLO 3</span>
          <span className="brand-tag">UNISEX SALON</span>
        </div>
        <span className="brand-divider" />
        {canReports ? (
          <nav className="view-tabs">
            <button className={billing ? 'active' : ''} onClick={() => onViewChange('billing')}>
              <ReceiptText size={15} /> Billing
            </button>
            <button className={view === 'reports' ? 'active' : ''} onClick={() => onViewChange('reports')}>
              <BarChart3 size={15} /> Reports
            </button>
          </nav>
        ) : (
          <span className="brand-sub">Billing Counter</span>
        )}
      </div>

      <div className="topbar-right">
        {onShowItems && (
          <button className="top-btn" onClick={onShowItems}>
            <ClipboardList size={16} /> Items
          </button>
        )}
        {onShowDevices && (
          <button className="top-btn" onClick={onShowDevices} title={PRINTER_TITLE[printerState]}>
            <Printer size={16} /> Devices
            <span className={'dot ' + printerState} />
          </button>
        )}
        <button className="top-btn" onClick={onShowMembership} title="Sell or check membership cards">
          <IdCard size={16} /> Membership
        </button>
        {billing && (
          <>
            <button className="top-btn" onClick={onShowReturn}>
              <RotateCcw size={16} /> Returns
            </button>
            <button className="top-btn" onClick={onShowHeld} disabled={!heldCount}>
              <PauseCircle size={16} /> Held bills
              {heldCount > 0 && <span className="count-badge">{heldCount}</span>}
            </button>

            <label
              className={'store-picker' + (storeLocked ? ' locked' : '')}
              title={user.storeName ? `You are assigned to ${user.storeName}` : storeLocked ? 'Clear or hold the current bill to switch store' : 'Switch store'}
            >
              <MapPin size={16} />
              <select value={storeId} disabled={storeLocked} onChange={(e) => onStoreChange(e.target.value)}>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </label>
          </>
        )}

        <div className="divider" />

        <ProfileMenu user={user} onLogout={onLogout} onShowSettings={onShowSettings} />
      </div>
    </header>
  )
}
