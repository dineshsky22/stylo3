import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Archive,
  CreditCard,
  Plug,
  Printer,
  ScanBarcode,
  Unplug,
  X,
} from 'lucide-react'
import { serialSupported } from '@/hooks/useDevices'
import { PAYTM_LINK_ENABLED, paytmReady } from '@/devices/paytmEdc'

function Toggle({ checked, onChange, label, hint, disabled }) {
  return (
    <label className={'toggle-row' + (disabled ? ' disabled' : '')}>
      <div>
        <div className="toggle-label">{label}</div>
        {hint && <div className="hint">{hint}</div>}
      </div>
      <input type="checkbox" className="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

function Segmented({ value, options, onChange }) {
  return (
    <div className="segmented">
      {options.map((o) => (
        <button key={o.value} className={value === o.value ? 'active' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

const STATUS_TEXT = {
  connected: 'Connected',
  connecting: 'Connecting…',
  disconnected: 'Not connected',
  error: 'Connection failed',
}

export default function DevicesModal({ devices, lastScan, onClose }) {
  const { settings, update, printerStatus, printerName, lastError, directReady, drawerLog } = devices
  const { printer, drawer, scanner, card } = settings
  const [message, setMessage] = useState(null)
  const { loadDrawerLog } = devices

  useEffect(() => {
    loadDrawerLog()
    // load once when the dialog opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const run = async (fn, okText) => {
    const res = await fn()
    if (!res) return
    setMessage(res.ok ? { type: 'ok', text: okText } : { type: 'error', text: res.message })
    setTimeout(() => setMessage(null), 3000)
  }

  const direct = printer.mode === 'direct'
  const paytmOn = PAYTM_LINK_ENABLED && card.provider === 'paytm'

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal wide devices-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h2>POS devices</h2>
            <div className="hint">Settings are saved on this billing computer</div>
          </div>
          <button className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        {message && <div className={message.type === 'ok' ? 'status ok' : 'error'}>{message.text}</div>}

        {/* ---------- Receipt printer ---------- */}
        <section className="device-card">
          <div className="device-head">
            <span className="device-icon"><Printer size={20} /></span>
            <div className="grow">
              <h3>Receipt printer</h3>
              <div className="hint">Thermal printer for the tax invoice</div>
            </div>
            {direct ? (
              <span className={'dev-status ' + (directReady ? 'on' : printerStatus === 'error' ? 'bad' : 'off')}>
                <i /> {STATUS_TEXT[printerStatus]}
              </span>
            ) : (
              <span className="dev-status on"><i /> System printer</span>
            )}
          </div>

          <div className="field-grid">
            <div>
              <div className="field-label">Connection</div>
              <Segmented
                value={printer.mode}
                onChange={(v) => update('printer', { mode: v })}
                options={[
                  { value: 'browser', label: 'Windows printer' },
                  { value: 'direct', label: 'Direct USB / Serial' },
                ]}
              />
            </div>
            <div>
              <div className="field-label">Paper width</div>
              <Segmented
                value={printer.paperWidth}
                onChange={(v) => update('printer', { paperWidth: v })}
                options={[
                  { value: 80, label: '80 mm' },
                  { value: 58, label: '58 mm' },
                ]}
              />
            </div>
          </div>

          {direct ? (
            <>
              {!serialSupported && (
                <div className="device-warn">
                  <AlertTriangle size={16} />{' '}
                  {typeof window !== 'undefined' && !window.isSecureContext
                    ? 'Direct printing needs the site on https://. Until then use "Browser print".'
                    : 'This browser cannot connect to printers directly. Open the app in Google Chrome or Microsoft Edge.'}
                </div>
              )}
              <div className="device-actions">
                {directReady ? (
                  <button className="btn outline sm" onClick={devices.disconnectPrinter}><Unplug size={14} /> Disconnect {printerName}</button>
                ) : (
                  <button className="btn soft sm" disabled={!serialSupported} onClick={() => run(devices.connectPrinter, 'Printer connected')}>
                    <Plug size={14} /> Connect printer
                  </button>
                )}
                <button className="btn outline sm" disabled={!directReady} onClick={() => run(devices.testPrint, 'Test page sent to printer')}>
                  <Printer size={14} /> Test print
                </button>
                <label className="inline-field">
                  Baud rate
                  <select value={printer.baudRate} onChange={(e) => update('printer', { baudRate: Number(e.target.value) })}>
                    {[9600, 19200, 38400, 115200].map((b) => <option key={b}>{b}</option>)}
                  </select>
                </label>
              </div>
              {printerStatus === 'error' && lastError && <div className="field-error">{lastError}</div>}
              <Toggle
                label="Print salon logo"
                checked={printer.printLogo}
                onChange={(v) => update('printer', { printLogo: v })}
              />
            </>
          ) : (
            <div className="hint device-note">
              Uses the printer installed in Windows. Set the thermal printer as the default printer. For one-click printing
              without the print dialog, start Chrome with <code>--kiosk-printing</code>.
            </div>
          )}

          <Toggle
            label="Print receipt automatically"
            hint="Prints as soon as the bill is saved"
            checked={printer.autoPrint}
            onChange={(v) => update('printer', { autoPrint: v })}
          />
          <div className="toggle-row">
            <div>
              <div className="toggle-label">Copies per bill</div>
              <div className="hint">{direct ? 'Second copy is marked "Store copy"' : 'Choose copies in the print dialog'}</div>
            </div>
            <Segmented
              value={printer.copies}
              onChange={(v) => update('printer', { copies: v })}
              options={[
                { value: 1, label: '1' },
                { value: 2, label: '2' },
              ]}
            />
          </div>
        </section>

        {/* ---------- Cash drawer ---------- */}
        <section className="device-card">
          <div className="device-head">
            <span className="device-icon"><Archive size={20} /></span>
            <div className="grow">
              <h3>Cash drawer</h3>
              <div className="hint">Connected to the receipt printer&apos;s drawer (RJ11) port</div>
            </div>
            <input type="checkbox" className="switch" checked={drawer.enabled} onChange={(e) => update('drawer', { enabled: e.target.checked })} />
          </div>

          {drawer.enabled && (
            <>
              {!direct && (
                <div className="device-warn">
                  <AlertTriangle size={16} /> In Windows printer mode the drawer is opened by the printer driver. Turn on
                  &quot;Open cash drawer&quot; in the printer preferences, or switch to Direct USB / Serial.
                </div>
              )}
              <Toggle
                label="Open on cash payment"
                hint="Drawer opens when a bill paid in cash is saved"
                checked={drawer.openOnCash}
                disabled={!direct}
                onChange={(v) => update('drawer', { openOnCash: v })}
              />
              <div className="toggle-row">
                <div>
                  <div className="toggle-label">Drawer pin</div>
                  <div className="hint">Try pin 5 if the drawer does not open</div>
                </div>
                <Segmented
                  value={drawer.pin}
                  onChange={(v) => update('drawer', { pin: v })}
                  options={[
                    { value: 2, label: 'Pin 2' },
                    { value: 5, label: 'Pin 5' },
                  ]}
                />
              </div>
              <div className="device-actions">
                <button
                  className="btn outline sm"
                  disabled={!directReady}
                  onClick={() => run(() => devices.openDrawer('no-sale', 'Opened from Devices'), 'Drawer opened (logged as No sale)')}
                >
                  <Archive size={14} /> Open drawer (No sale)
                </button>
                <span className="hint">Recent manual opens (all stores)</span>
              </div>
              {drawerLog.length > 0 && (
                <div className="drawer-log">
                  {drawerLog.slice(0, 3).map((l) => (
                    <div key={l.time} className="small muted">
                      {new Date(l.time).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })} · {l.by ? `${l.by} · ` : ''}{l.note || 'No sale'}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </section>

        {/* ---------- Barcode scanner ---------- */}
        <section className="device-card">
          <div className="device-head">
            <span className="device-icon"><ScanBarcode size={20} /></span>
            <div className="grow">
              <h3>Barcode scanner</h3>
              <div className="hint">USB or Bluetooth scanner in keyboard mode, no driver needed</div>
            </div>
            <input type="checkbox" className="switch" checked={scanner.enabled} onChange={(e) => update('scanner', { enabled: e.target.checked })} />
          </div>
          {scanner.enabled && (
            <>
              <Toggle label="Beep on scan" checked={scanner.beep} onChange={(v) => update('scanner', { beep: v })} />
              <div className={'scan-test' + (lastScan ? ' got' : '')}>
                <ScanBarcode size={18} />
                {lastScan ? (
                  <span>
                    Scanned <b>{lastScan.code}</b> · {lastScan.item ? lastScan.item.name : 'No matching item'}
                  </span>
                ) : (
                  <span>Scan any product now to test the scanner</span>
                )}
              </div>
            </>
          )}
        </section>

        {/* ---------- Card machine ---------- */}
        <section className="device-card">
          <div className="device-head">
            <span className="device-icon"><CreditCard size={20} /></span>
            <div className="grow">
              <h3>Card machine & UPI</h3>
              <div className="hint">Paytm machine at the counter. Enter the amount on the machine, then the approval code here.</div>
            </div>
            {paytmOn && (
              <span className={'dev-status ' + (paytmReady(card) ? 'on' : 'bad')}>
                <i /> {paytmReady(card) ? 'Paytm linked' : 'Setup needed'}
              </span>
            )}
          </div>
          {PAYTM_LINK_ENABLED && (
            <div>
              <div className="field-label">Machine</div>
              <Segmented
                value={card.provider}
                onChange={(v) => update('card', { provider: v })}
                options={[
                  { value: 'paytm', label: 'Paytm EDC (linked)' },
                  { value: 'manual', label: 'Standalone machine' },
                ]}
              />
            </div>
          )}

          {paytmOn ? (
            <>
              <div className="hint device-note">
                Billing sends the amount straight to the Paytm machine, so the cashier does not type it again. The
                approval code comes back automatically and is printed on the bill.
              </div>
              {(
                <>
                  <div className="field-grid three">
                    <label>
                      <div className="field-label">Merchant ID (MID)</div>
                      <input className="text-input" value={card.mid} onChange={(e) => update('card', { mid: e.target.value.trim() })} placeholder="From Paytm for Business" />
                    </label>
                    <label>
                      <div className="field-label">Machine ID (TID)</div>
                      <input className="text-input" value={card.tid} onChange={(e) => update('card', { tid: e.target.value.trim() })} placeholder="Printed on the machine" />
                    </label>
                    <label>
                      <div className="field-label">Billing server URL</div>
                      <input className="text-input" value={card.apiBase} onChange={(e) => update('card', { apiBase: e.target.value.trim() })} />
                    </label>
                  </div>
                  <div className="device-warn">
                    <AlertTriangle size={16} /> The Paytm merchant key is kept only on the billing server, never on this
                    computer. Ask Paytm to enable &quot;EDC payment request&quot; integration for this MID.
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              <Toggle
                label="Ask for card approval code"
                hint="Cashier enters the approval code or last 4 digits printed on the card slip"
                checked={card.requireRef}
                onChange={(v) => update('card', { requireRef: v })}
              />
              <Toggle
                label="Ask for UPI transaction ID"
                hint="Optional field shown for UPI payments"
                checked={card.upiRef}
                onChange={(v) => update('card', { upiRef: v })}
              />
            </>
          )}
        </section>
      </div>
    </div>
  )
}
