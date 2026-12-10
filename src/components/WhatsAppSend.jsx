import { useState } from 'react'
import { Loader2, MessageCircle } from 'lucide-react'

// 10-digit Indian mobile → 91XXXXXXXXXX, or null
const waNumber = (raw) => {
  const d = String(raw || '').replace(/\D/g, '').replace(/^0+/, '')
  if (/^[6-9]\d{9}$/.test(d)) return '91' + d
  if (/^91[6-9]\d{9}$/.test(d)) return d
  return null
}

// Picture of an element on screen: the bill (ReceiptPaper, id="receipt") or a membership card (id="membership-card")
export async function screenPhoto(nodeId) {
  const node = document.getElementById(nodeId)
  if (!node) throw new Error('Nothing to send was found on screen')
  const { toBlob } = await import('html-to-image')
  // On screen the bill sits in a scroll box: take the whole bill, without scrollbars
  const blob = await toBlob(node, {
    pixelRatio: 2,
    backgroundColor: '#ffffff',
    width: node.scrollWidth,
    height: node.scrollHeight,
    style: { margin: '0', boxShadow: 'none', border: 'none', borderRadius: '0', maxHeight: 'none', height: `${node.scrollHeight}px`, overflow: 'visible' },
  })
  if (!blob) throw new Error('Could not make the photo')
  return blob
}

export function download(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Sends a photo of the bill on WhatsApp
export default function WhatsAppSend({ bill }) {
  if (bill.cancelled) return null
  return <WhatsAppPhoto nodeId="receipt" fileName={`${bill.billNo}.png`} phone={bill.customer?.phone} what="bill" />
}

// Sends a photo of something on screen on WhatsApp.
// Computer: the photo is copied and the customer's chat opens in the WhatsApp app; the cashier presses Ctrl + V and Send.
// Phone: the share screen opens with the photo; the cashier picks WhatsApp and the customer.
export function WhatsAppPhoto({ nodeId, fileName, phone: initialPhone, what = 'bill' }) {
  const [phone, setPhone] = useState(initialPhone || '')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const billPhoto = () => screenPhoto(nodeId)

  const isPhone = typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)

  const send = async () => {
    setError('')
    setNote('')
    const to = waNumber(phone)
    if (!isPhone && !to) return setError('Enter a 10-digit mobile number')
    setBusy(true)
    try {
      if (isPhone) {
        const file = new File([await billPhoto()], fileName, { type: 'image/png' })
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file] })
        } else {
          download(file, fileName)
          setNote(`Photo of the ${what} saved. Attach it in WhatsApp.`)
        }
        return
      }
      // The photo is made while copying, so the copy still counts as part of the click
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': billPhoto() })])
        setNote(`Photo of the ${what} copied. In WhatsApp press Ctrl + V, then Send.`)
      } catch {
        download(await billPhoto(), fileName)
        setNote(`Photo of the ${what} saved to Downloads. In WhatsApp attach it, then Send.`)
      }
      window.location.href = `whatsapp://send?phone=${to}`
    } catch (e) {
      if (e?.name !== 'AbortError') setError(e.message || `Could not send the ${what} photo`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="wa-send no-print">
      <div className="wa-row">
        {!isPhone && (
          <input
            className="text-input"
            type="tel"
            inputMode="numeric"
            maxLength={14}
            placeholder="Mobile number"
            aria-label="Customer mobile number for WhatsApp"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value)
              setError('')
            }}
            onKeyDown={(e) => e.key === 'Enter' && send()}
          />
        )}
        <button type="button" className="btn wa lg" onClick={send} disabled={busy} title={`Send a photo of this ${what} on WhatsApp`}>
          {busy ? <Loader2 size={18} className="spin" /> : <MessageCircle size={18} />} Send {what} on WhatsApp
        </button>
      </div>
      {error && <div className="field-error">{error}</div>}
      {note && <div className="wa-note">{note}</div>}
    </div>
  )
}
