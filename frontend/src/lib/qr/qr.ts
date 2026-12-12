import qrcode from 'qrcode-generator'
import jsQR from 'jsqr'
import { DevError } from '../dev/errors'

export type Ecc = 'L' | 'M' | 'Q' | 'H'

export interface QrMatrix {
  size: number
  /** modules[row][col] is true for a dark module. */
  modules: boolean[][]
  version: number
}

// Encode text as UTF-8 (the library default is a single-byte encoding that mangles non-Latin text).
qrcode.stringToBytes = (s: string) => Array.from(new TextEncoder().encode(s))

/** Largest payload in bytes for each ECC level at version 40 (ISO/IEC 18004, byte mode). */
export const MAX_BYTES: Record<Ecc, number> = { L: 2953, M: 2331, Q: 1663, H: 1273 }

export function makeQr(text: string, ecc: Ecc): QrMatrix {
  if (text === '') throw new DevError('Enter some text to put in the QR code.')
  const bytes = new TextEncoder().encode(text).length
  if (bytes > MAX_BYTES[ecc])
    throw new DevError(
      `This text is ${bytes.toLocaleString('en-US')} bytes. A QR code with error correction ${ecc} holds at most ${MAX_BYTES[ecc].toLocaleString('en-US')} bytes. Shorten the text or lower the error correction.`,
    )
  const qr = qrcode(0, ecc) // version 0 = choose the smallest that fits
  qr.addData(text, 'Byte')
  try {
    qr.make()
  } catch {
    throw new DevError('This text does not fit in a QR code. Shorten it.')
  }
  const size = qr.getModuleCount()
  const modules = Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (_, c) => qr.isDark(r, c)),
  )
  return { size, modules, version: (size - 17) / 4 }
}

/** Quiet zone is 4 modules, as the standard requires; readers fail without it. */
export function toSvg(
  m: QrMatrix,
  opts: { moduleSize: number; margin?: number } = { moduleSize: 8 },
): string {
  const margin = opts.margin ?? 4
  const n = m.size + margin * 2
  const parts: string[] = []
  m.modules.forEach((row, r) => {
    let c = 0
    while (c < row.length) {
      if (!row[c]) {
        c++
        continue
      }
      let end = c
      while (end < row.length && row[end]) end++
      parts.push(`M${c + margin} ${r + margin}h${end - c}v1h${c - end}z`)
      c = end
    }
  })
  const px = n * opts.moduleSize
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${px}" height="${px}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#ffffff"/><path d="${parts.join('')}" fill="#000000"/></svg>`
}

/** RGBA pixels (white background, black modules) at an integer scale, with the quiet zone. */
export function toImageData(
  m: QrMatrix,
  scale: number,
  margin = 4,
): { data: Uint8ClampedArray; width: number; height: number } {
  const n = (m.size + margin * 2) * scale
  const data = new Uint8ClampedArray(n * n * 4).fill(255)
  for (let r = 0; r < m.size; r++)
    for (let c = 0; c < m.size; c++) {
      if (!m.modules[r]?.[c]) continue
      for (let y = 0; y < scale; y++)
        for (let x = 0; x < scale; x++) {
          const i = (((r + margin) * scale + y) * n + (c + margin) * scale + x) * 4
          data[i] = data[i + 1] = data[i + 2] = 0
        }
    }
  return { data, width: n, height: n }
}

/** Wi-Fi sign-in text per the de-facto standard used by phone cameras. */
export function wifiPayload(o: {
  ssid: string
  password: string
  security: 'WPA' | 'WEP' | 'nopass'
  hidden: boolean
}): string {
  if (o.ssid === '') throw new DevError('Enter the network name (SSID).')
  if (o.security !== 'nopass' && o.password === '')
    throw new DevError('Enter the password, or choose "No password".')
  const esc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1')
  return `WIFI:T:${o.security};S:${esc(o.ssid)};${o.security === 'nopass' ? '' : `P:${esc(o.password)};`}${o.hidden ? 'H:true;' : ''};`
}

export interface DecodedQr {
  text: string
  /** 'url' when the text starts with http(s)://, 'wifi' for WIFI: payloads, else 'text'. */
  kind: 'url' | 'wifi' | 'text'
}

export function classify(text: string): DecodedQr['kind'] {
  if (/^https?:\/\//i.test(text)) return 'url'
  if (/^WIFI:/i.test(text)) return 'wifi'
  return 'text'
}

/** Reads one QR code from RGBA pixels. Returns null when none is found (never throws on bad pixels). */
export function decodeQr(img: {
  data: Uint8ClampedArray
  width: number
  height: number
}): DecodedQr | null {
  if (img.width <= 0 || img.height <= 0 || img.data.length < img.width * img.height * 4) return null
  const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' })
  if (!hit) return null
  // jsQR returns a binary string for byte payloads; prefer its UTF-8 decoding of the raw bytes.
  const text = hit.binaryData?.length
    ? new TextDecoder('utf-8', { fatal: false }).decode(Uint8Array.from(hit.binaryData))
    : hit.data
  return { text, kind: classify(text) }
}
