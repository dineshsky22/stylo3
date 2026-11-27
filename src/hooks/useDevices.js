import { useCallback, useEffect, useRef, useState } from 'react'
import usePersistentState from './usePersistentState'

const logoSrc = '/stylo3-logo.png'
import { buildReceipt, buildTestPage, drawerKick, rasterImage } from '@/devices/escpos'

export const DEFAULT_DEVICE_SETTINGS = {
  printer: {
    mode: 'browser', // 'browser' = system print dialog, 'direct' = ESC/POS over USB/serial
    paperWidth: 80,
    baudRate: 9600,
    autoPrint: true,
    copies: 1,
    printLogo: true,
  },
  drawer: { enabled: true, openOnCash: true, pin: 2 },
  scanner: { enabled: true, beep: true },
  card: {
    provider: 'manual', // 'paytm' = Paytm EDC linked to billing, 'manual' = standalone machine
    mid: '',
    tid: '',
    apiBase: '/api/paytm-edc',
    requireRef: true,
    upiRef: false,
  },
}

export const serialSupported = typeof navigator !== 'undefined' && 'serial' in navigator

// Short beep for scanner feedback
let audioCtx
export function beep(ok = true) {
  try {
    audioCtx ||= new AudioContext()
    const osc = audioCtx.createOscillator()
    const gain = audioCtx.createGain()
    osc.type = 'square'
    osc.frequency.value = ok ? 1800 : 320
    gain.gain.value = 0.05
    osc.connect(gain).connect(audioCtx.destination)
    osc.start()
    osc.stop(audioCtx.currentTime + (ok ? 0.08 : 0.25))
  } catch {
    // audio not available - ignore
  }
}

const merge = (saved) =>
  Object.fromEntries(Object.entries(DEFAULT_DEVICE_SETTINGS).map(([k, v]) => [k, { ...v, ...(saved?.[k] || {}) }]))

export default function useDevices(storeId) {
  const [saved, setSaved] = usePersistentState('devices', DEFAULT_DEVICE_SETTINGS)
  const settings = merge(saved)
  const [drawerLog, setDrawerLog] = useState([])

  const portRef = useRef(null)
  const logoRef = useRef(null)
  const handledRef = useRef(new Set())
  const [printerStatus, setPrinterStatus] = useState('disconnected') // disconnected | connecting | connected | error
  const [printerName, setPrinterName] = useState('')
  const [lastError, setLastError] = useState('')

  const update = useCallback(
    (section, patch) => setSaved((s) => ({ ...merge(s), [section]: { ...merge(s)[section], ...patch } })),
    [setSaved],
  )

  const openPort = useCallback(async (port, baudRate) => {
    setPrinterStatus('connecting')
    try {
      if (!port.writable) await port.open({ baudRate })
      portRef.current = port
      const info = port.getInfo?.() || {}
      setPrinterName(info.usbVendorId ? `USB ${info.usbVendorId.toString(16)}:${(info.usbProductId || 0).toString(16)}` : 'Serial port')
      setPrinterStatus('connected')
      setLastError('')
      return { ok: true }
    } catch (e) {
      portRef.current = null
      setPrinterStatus('error')
      const message = e.message || 'Could not open the printer port'
      setLastError(message)
      return { ok: false, message }
    }
  }, [])

  // Reconnect to a printer that was already allowed in this browser
  const { mode, baudRate } = settings.printer
  useEffect(() => {
    if (!serialSupported || mode !== 'direct' || portRef.current) return
    navigator.serial.getPorts().then((ports) => ports[0] && openPort(ports[0], baudRate))
  }, [mode, baudRate, openPort])

  useEffect(() => {
    if (!serialSupported) return
    const onDisconnect = (e) => {
      if (e.target === portRef.current) {
        portRef.current = null
        setPrinterStatus('disconnected')
      }
    }
    navigator.serial.addEventListener('disconnect', onDisconnect)
    return () => navigator.serial.removeEventListener('disconnect', onDisconnect)
  }, [])

  const connectPrinter = async () => {
    if (!serialSupported) return { ok: false, message: 'This browser cannot talk to USB/serial printers. Use Google Chrome or Microsoft Edge.' }
    try {
      const port = await navigator.serial.requestPort()
      return openPort(port, settings.printer.baudRate)
    } catch (e) {
      // NotFoundError = the cashier closed the port picker
      return e.name === 'NotFoundError' ? null : { ok: false, message: e.message }
    }
  }

  const disconnectPrinter = async () => {
    const port = portRef.current
    portRef.current = null
    setPrinterStatus('disconnected')
    try {
      await port?.close()
      await port?.forget?.()
    } catch {
      // already closed
    }
  }

  const write = async (bytes) => {
    const port = portRef.current
    if (!port?.writable) throw new Error('Printer is not connected')
    const writer = port.writable.getWriter()
    try {
      await writer.write(bytes)
    } finally {
      writer.releaseLock()
    }
  }

  const getLogo = async () => {
    if (!settings.printer.printLogo) return null
    const width = settings.printer.paperWidth === 58 ? 256 : 320
    if (logoRef.current?.width !== width) {
      try {
        logoRef.current = { width, bytes: await rasterImage(logoSrc, width) }
      } catch {
        return null
      }
    }
    return logoRef.current.bytes
  }

  const direct = settings.printer.mode === 'direct'
  const directReady = direct && printerStatus === 'connected'

  // Returns { ok, message }
  const printBill = async (bill, { copies = settings.printer.copies } = {}) => {
    if (!direct) {
      window.print()
      return { ok: true }
    }
    try {
      const logo = await getLogo()
      for (let i = 0; i < copies; i++) {
        await write(buildReceipt(bill, { paperWidth: settings.printer.paperWidth, logo, copyLabel: copies > 1 ? (i === 0 ? 'Customer copy' : 'Store copy') : '' }))
      }
      return { ok: true }
    } catch (e) {
      setLastError(e.message)
      return { ok: false, message: e.message }
    }
  }

  const testPrint = async () => {
    try {
      await write(buildTestPage({ paperWidth: settings.printer.paperWidth, logo: await getLogo() }))
      return { ok: true }
    } catch (e) {
      setLastError(e.message)
      return { ok: false, message: e.message }
    }
  }

  // reason: 'sale' (cash bill) or 'no-sale' (manual open, logged for audit)
  const openDrawer = async (reason = 'no-sale', note = '') => {
    if (!settings.drawer.enabled) return { ok: false, message: 'Cash drawer is turned off in Devices' }
    if (!directReady) return { ok: false, message: 'Connect the receipt printer (Direct mode) to open the drawer' }
    try {
      await write(new Uint8Array(drawerKick(settings.drawer.pin)))
      if (reason === 'no-sale') {
        // Logged on the server for the admin's audit
        await fetch('/api/drawer-log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ storeId, note }) })
        setDrawerLog((log) => [{ time: new Date().toISOString(), note }, ...log].slice(0, 50))
      }
      return { ok: true }
    } catch (e) {
      setLastError(e.message)
      return { ok: false, message: e.message }
    }
  }

  // Runs once per new bill: open the drawer for cash and auto print the receipt
  const handleSale = async (bill) => {
    if (handledRef.current.has(bill.billNo)) return null
    handledRef.current.add(bill.billNo)
    const tookCash = bill.payments.some((p) => p.mode === 'cash')
    if (tookCash && settings.drawer.enabled && settings.drawer.openOnCash && directReady) await openDrawer('sale')
    if (settings.printer.autoPrint) {
      const res = await printBill(bill)
      if (!res.ok) return `Receipt not printed: ${res.message}`
    }
    return null
  }

  return {
    settings,
    update,
    printerStatus,
    printerName,
    lastError,
    directReady,
    drawerLog,
    loadDrawerLog: async () => {
      const res = await fetch('/api/drawer-log')
      if (res.ok) setDrawerLog((await res.json()).logs)
    },
    connectPrinter,
    disconnectPrinter,
    printBill,
    testPrint,
    openDrawer,
    handleSale,
  }
}
