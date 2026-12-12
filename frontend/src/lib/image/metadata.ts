import { sniffImage } from '../pdf/imageinfo'
import { ImageError } from './errors'

/**
 * Lossless metadata removal. Image data is never decoded or re-encoded: segments/chunks are dropped at the
 * byte level and everything else is copied unchanged.
 *
 * Removed: EXIF (including GPS location, camera, timestamps), XMP, IPTC/Photoshop blocks, comments, text
 * chunks, multi-picture/thumbnail extensions and unknown application segments.
 * Kept: the pixel data, the ICC colour profile (removing it would change how colours look), JFIF and Adobe
 * colour-transform markers, gamma/chromaticity/sRGB and pixel-density chunks.
 * EXIF orientation is kept as a minimal tag (nothing else) so rotated photos still display upright, unless
 * `keepOrientation` is false.
 */
export interface StripResult {
  bytes: Uint8Array
  format: 'jpeg' | 'png' | 'webp'
  /** Human-readable categories that were actually present and removed. */
  removed: string[]
  hadGps: boolean
  /** Orientation tag (2-8) that was kept as a minimal EXIF tag, or 1 if none. */
  orientationKept: number
}

export interface StripOptions {
  keepOrientation?: boolean
}

// ---------- EXIF / TIFF helpers ----------

export interface TiffInfo {
  orientation: number
  hasGps: boolean
}

/** Parse the bits of an EXIF TIFF block we care about. Never throws; unreadable data gives defaults. */
export function parseTiff(t: Uint8Array): TiffInfo {
  const info: TiffInfo = { orientation: 1, hasGps: false }
  try {
    if (t.length < 8) return info
    const v = new DataView(t.buffer, t.byteOffset, t.byteLength)
    const sig = String.fromCharCode(t[0] ?? 0, t[1] ?? 0)
    const little = sig === 'II'
    if (!little && sig !== 'MM') return info
    const ifd = v.getUint32(4, little)
    if (ifd + 2 > t.length) return info
    const count = Math.min(v.getUint16(ifd, little), 512)
    for (let k = 0; k < count; k++) {
      const e = ifd + 2 + k * 12
      if (e + 12 > t.length) break
      const tag = v.getUint16(e, little)
      if (tag === 0x0112) {
        const o = v.getUint16(e + 8, little)
        if (o >= 1 && o <= 8) info.orientation = o
      } else if (tag === 0x8825) {
        info.hasGps = true
      }
    }
  } catch {
    /* ignore malformed EXIF */
  }
  return info
}

/** 26-byte little-endian TIFF block containing only the orientation tag. */
export function minimalTiff(orientation: number): Uint8Array {
  const t = new Uint8Array(26)
  const v = new DataView(t.buffer)
  t[0] = 0x49
  t[1] = 0x49
  v.setUint16(2, 42, true)
  v.setUint32(4, 8, true)
  v.setUint16(8, 1, true)
  v.setUint16(10, 0x0112, true)
  v.setUint16(12, 3, true)
  v.setUint32(14, 1, true)
  v.setUint16(18, orientation, true)
  return t
}

function ascii(b: Uint8Array, start: number, end: number): string {
  let s = ''
  for (let i = start; i < end && i < b.length; i++) s += String.fromCharCode(b[i] ?? 0)
  return s
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

const damaged = () =>
  new ImageError('invalid', 'This image looks damaged and its metadata cannot be read safely.')

// ---------- JPEG ----------

function jpegExifSegment(orientation: number): Uint8Array {
  const tiff = minimalTiff(orientation)
  const seg = new Uint8Array(2 + 2 + 6 + tiff.length)
  seg[0] = 0xff
  seg[1] = 0xe1
  new DataView(seg.buffer).setUint16(2, 2 + 6 + tiff.length)
  seg.set([0x45, 0x78, 0x69, 0x66, 0, 0], 4) // "Exif\0\0"
  seg.set(tiff, 10)
  return seg
}

function hasEoi(b: Uint8Array, from: number): boolean {
  for (let k = from; k + 1 < b.length; k++) if (b[k] === 0xff && b[k + 1] === 0xd9) return true
  return false
}

function stripJpeg(b: Uint8Array, opts: StripOptions): StripResult {
  const removed = new Set<string>()
  let hadGps = false
  let orientation = 1
  const kept: Uint8Array[] = []
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let i = 2
  let tail: Uint8Array | null = null
  while (i < b.length) {
    if (b[i] !== 0xff) throw damaged()
    let marker = b[i + 1] ?? 0
    let m = i + 1
    while (marker === 0xff && m + 1 < b.length) {
      m++
      marker = b[m] ?? 0
    }
    const segStart = m - 1
    if (marker === 0xd9) {
      tail = b.subarray(segStart)
      break
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      kept.push(b.subarray(segStart, m + 1))
      i = m + 1
      continue
    }
    if (m + 3 > b.length) throw damaged()
    const len = v.getUint16(m + 1)
    const end = m + 1 + len
    if (len < 2 || end > b.length) throw damaged()
    const seg = b.subarray(segStart, end)
    const payload = b.subarray(m + 3, end)
    if (marker === 0xda) {
      tail = b.subarray(segStart) // scan header + entropy-coded data + EOI, copied untouched
      // Inside entropy-coded data every 0xFF is followed by 0x00 or a restart marker, so FF D9 can only be the real end.
      // A file cut off during download has no EOI and must be reported as damaged, not passed on as "no metadata".
      if (!hasEoi(tail, 2 + len)) throw damaged()
      break
    }
    let keep = true
    if (marker === 0xe0) {
      keep = ascii(payload, 0, 5) === 'JFIF\0'
      if (!keep) removed.add('thumbnail extension')
    } else if (marker === 0xe1) {
      keep = false
      if (ascii(payload, 0, 6) === 'Exif\0\0') {
        removed.add('EXIF')
        const info = parseTiff(payload.subarray(6))
        hadGps = hadGps || info.hasGps
        orientation = info.orientation
      } else if (ascii(payload, 0, 4) === 'http') removed.add('XMP')
      else removed.add('other metadata')
    } else if (marker === 0xe2) {
      keep = ascii(payload, 0, 12) === 'ICC_PROFILE\0'
      if (!keep)
        removed.add(ascii(payload, 0, 4) === 'MPF\0' ? 'multi-picture data' : 'other metadata')
    } else if (marker === 0xee) {
      keep = ascii(payload, 0, 5) === 'Adobe'
      if (!keep) removed.add('other metadata')
    } else if (marker === 0xed) {
      keep = false
      removed.add('IPTC/Photoshop')
    } else if (marker === 0xfe) {
      keep = false
      removed.add('comments')
    } else if (marker >= 0xe3 && marker <= 0xef) {
      keep = false
      removed.add('other metadata')
    }
    if (keep) kept.push(seg)
    i = end
  }
  if (!tail) throw damaged()

  const keepO = opts.keepOrientation !== false && orientation !== 1
  const parts: Uint8Array[] = [b.subarray(0, 2)]
  if (keepO) {
    const first = kept[0]
    const jfifFirst = first !== undefined && first[1] === 0xe0
    if (jfifFirst && first) parts.push(first)
    parts.push(jpegExifSegment(orientation))
    parts.push(...kept.slice(jfifFirst ? 1 : 0))
  } else {
    parts.push(...kept)
  }
  parts.push(tail)
  return {
    bytes: concat(parts),
    format: 'jpeg',
    removed: [...removed],
    hadGps,
    orientationKept: keepO ? orientation : 1,
  }
}

// ---------- PNG ----------

let crcTable: Uint32Array | null = null
export function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      crcTable[n] = c >>> 0
    }
  }
  let c = 0xffffffff
  for (const byte of data) c = (crcTable[(c ^ byte) & 0xff] as number) ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const v = new DataView(out.buffer)
  v.setUint32(0, data.length)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(data, 8)
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

const PNG_DROP = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME'])

function stripPng(b: Uint8Array, opts: StripOptions): StripResult {
  const removed = new Set<string>()
  let hadGps = false
  let orientation = 1
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const kept: Uint8Array[] = []
  let i = 8
  let sawEnd = false
  let ihdrEnd = 8
  while (i + 12 <= b.length) {
    const len = v.getUint32(i)
    const type = ascii(b, i + 4, i + 8)
    const end = i + 12 + len
    if (end > b.length) throw damaged()
    const chunk = b.subarray(i, end)
    if (PNG_DROP.has(type)) {
      if (type === 'eXIf') {
        removed.add('EXIF')
        const info = parseTiff(b.subarray(i + 8, i + 8 + len))
        hadGps = hadGps || info.hasGps
        orientation = info.orientation
      } else if (type === 'tIME') removed.add('timestamp')
      else if (type === 'iTXt' && ascii(b, i + 8, i + 8 + 17) === 'XML:com.adobe.xmp')
        removed.add('XMP')
      else removed.add('text comments')
    } else {
      kept.push(chunk)
      if (type === 'IHDR') ihdrEnd = kept.length
    }
    i = end
    if (type === 'IEND') {
      sawEnd = true
      break
    }
  }
  if (!sawEnd) throw damaged()
  const keepO = opts.keepOrientation !== false && orientation !== 1
  if (keepO) kept.splice(ihdrEnd, 0, pngChunk('eXIf', minimalTiff(orientation)))
  return {
    bytes: concat([b.subarray(0, 8), ...kept]),
    format: 'png',
    removed: [...removed],
    hadGps,
    orientationKept: keepO ? orientation : 1,
  }
}

// ---------- WebP ----------

function stripWebp(b: Uint8Array, opts: StripOptions): StripResult {
  const removed = new Set<string>()
  let hadGps = false
  let orientation = 1
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const chunks: { type: string; data: Uint8Array }[] = []
  let i = 12
  while (i + 8 <= b.length) {
    const type = ascii(b, i, i + 4)
    const len = v.getUint32(i + 4, true)
    const end = i + 8 + len
    if (end > b.length) throw damaged()
    const data = b.subarray(i + 8, end)
    if (type === 'EXIF') {
      removed.add('EXIF')
      const t = ascii(data, 0, 6) === 'Exif\0\0' ? data.subarray(6) : data
      const info = parseTiff(t)
      hadGps = hadGps || info.hasGps
      orientation = info.orientation
    } else if (type === 'XMP ') {
      removed.add('XMP')
    } else {
      chunks.push({ type, data })
    }
    i = end + (len & 1)
  }
  const keepO = opts.keepOrientation !== false && orientation !== 1
  const vp8x = chunks.find((c) => c.type === 'VP8X')
  if (vp8x) {
    const flags = new Uint8Array(vp8x.data)
    flags[0] = (flags[0] ?? 0) & ~0x0c // clear EXIF (0x08) and XMP (0x04) flags
    if (keepO) flags[0] = (flags[0] ?? 0) | 0x08
    vp8x.data = flags
  }
  if (keepO && vp8x) chunks.push({ type: 'EXIF', data: minimalTiff(orientation) })
  const body: Uint8Array[] = []
  for (const c of chunks) {
    const h = new Uint8Array(8)
    for (let k = 0; k < 4; k++) h[k] = c.type.charCodeAt(k)
    new DataView(h.buffer).setUint32(4, c.data.length, true)
    body.push(h, c.data)
    if (c.data.length & 1) body.push(new Uint8Array(1))
  }
  const payload = concat(body)
  const head = new Uint8Array(12)
  head.set([0x52, 0x49, 0x46, 0x46], 0)
  new DataView(head.buffer).setUint32(4, 4 + payload.length, true)
  head.set([0x57, 0x45, 0x42, 0x50], 8)
  return {
    bytes: concat([head, payload]),
    format: 'webp',
    removed: [...removed],
    hadGps,
    orientationKept: keepO && vp8x ? orientation : 1,
  }
}

/** Remove metadata from a JPEG, PNG or WebP without re-encoding. */
export function stripMetadata(bytes: Uint8Array, opts: StripOptions = {}): StripResult {
  const kind = sniffImage(bytes)
  if (kind === 'jpeg') return stripJpeg(bytes, opts)
  if (kind === 'png') return stripPng(bytes, opts)
  if (kind === 'webp') return stripWebp(bytes, opts)
  if (kind === 'gif')
    throw new ImageError(
      'unsupported',
      'GIF files are not supported here. Convert the GIF to PNG instead.',
    )
  throw new ImageError('unsupported', 'Only JPEG, PNG and WebP images are supported.')
}
