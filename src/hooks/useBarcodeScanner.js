import { useEffect, useRef } from 'react'

// USB/Bluetooth barcode scanners act like a keyboard: they "type" the code very fast and press Enter.
// This listens on the whole page so a scan works even when the search box is not focused.
// Text fields handle their own input (the catalog search already accepts scans), so they are skipped.
const MAX_GAP_MS = 50
const MIN_LENGTH = 4

const isTextField = (el) =>
  el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)

export default function useBarcodeScanner(onScan, enabled = true) {
  const buffer = useRef('')
  const lastTime = useRef(0)
  const handler = useRef(onScan)

  useEffect(() => {
    handler.current = onScan
  })

  useEffect(() => {
    if (!enabled) return
    const onKey = (e) => {
      if (isTextField(e.target) || e.ctrlKey || e.altKey || e.metaKey) return
      const now = performance.now()
      const gap = now - lastTime.current
      lastTime.current = now

      if (e.key === 'Enter') {
        const code = buffer.current
        buffer.current = ''
        if (code.length >= MIN_LENGTH && gap < MAX_GAP_MS * 4) {
          // Stop Enter from also clicking whatever button has focus
          e.preventDefault()
          e.stopPropagation()
          handler.current(code)
        }
        return
      }
      if (e.key.length !== 1) return
      buffer.current = gap > MAX_GAP_MS ? e.key : buffer.current + e.key
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [enabled])
}
