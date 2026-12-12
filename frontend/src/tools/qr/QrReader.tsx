import { useState } from 'react'
import { classify, decodeQr, type DecodedQr } from '../../lib/qr/qr'
import { Output } from '../dev/parts'
import { ErrorBox, FileDropzone, Status } from '../shared'

const MAX_PIXELS = 25_000_000
const MAX_BYTES = 30 * 1024 * 1024

async function toPixels(file: File) {
  const bmp = await createImageBitmap(file)
  try {
    const k = Math.min(1, Math.sqrt(MAX_PIXELS / (bmp.width * bmp.height)))
    const w = Math.max(1, Math.floor(bmp.width * k))
    const h = Math.max(1, Math.floor(bmp.height * k))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('canvas')
    ctx.fillStyle = '#ffffff' // transparent PNGs are read on white
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(bmp, 0, 0, w, h)
    return ctx.getImageData(0, 0, w, h)
  } finally {
    bmp.close()
  }
}

export default function QrReader() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<DecodedQr | null>(null)
  const [name, setName] = useState('')
  const [none, setNone] = useState(false)

  const load = async (f: File) => {
    setError(null)
    setResult(null)
    setNone(false)
    setName(f.name)
    if (f.size > MAX_BYTES) return setError(`"${f.name}" is larger than 30 MB.`)
    setBusy(true)
    try {
      const px = await toPixels(f)
      const r = decodeQr(px)
      if (r) setResult(r)
      else setNone(true)
    } catch {
      setError('This file could not be read as an image.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <FileDropzone
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,.png,.jpg,.jpeg,.webp,.gif,.bmp"
        label="Choose an image with a QR code or drop it here"
        hint="Read in your browser. Nothing is uploaded."
        onFiles={(f) => f[0] && void load(f[0])}
        disabled={busy}
      />
      {busy && <Status>Reading {name}...</Status>}
      <ErrorBox message={error} />
      {none && (
        <p role="status" className="rounded border border-amber-600 bg-amber-50 p-3 text-amber-950">
          No QR code was found in {name}. Try a sharper, larger image where the whole code and its
          white border are visible.
        </p>
      )}
      {result && (
        <div className="space-y-2">
          <p role="status" className="font-medium text-green-900">
            QR code read from {name}.
          </p>
          {result.kind === 'url' && (
            <p className="rounded border border-amber-600 bg-amber-50 p-3 text-sm text-amber-950">
              This code contains a web link. It is shown as text and not opened. Only visit links
              you trust.
            </p>
          )}
          {result.kind === 'wifi' && (
            <p className="text-sm text-slate-800">
              This is a Wi-Fi sign-in code (it contains the password).
            </p>
          )}
          <Output
            label="Text in the QR code"
            value={result.text}
            filename="qr-text.txt"
            mime="text/plain;charset=utf-8"
          />
          <p className="text-sm text-slate-700">Type: {classify(result.text)}.</p>
        </div>
      )}
      <p className="text-sm text-slate-700">
        Reads one QR code from a picture. Camera scanning is not offered. Damaged, tiny, blurred or
        heavily tilted codes may not be found, and that does not mean the code is invalid. Several
        codes in one image: only one is returned.
      </p>
    </div>
  )
}
