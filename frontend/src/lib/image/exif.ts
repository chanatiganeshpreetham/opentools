import { sniffImage } from '../pdf/imageinfo'

export type ExifValue = string | number | (string | number)[]
export interface ExifTag {
  ifd: 'IFD0' | 'Exif' | 'GPS' | 'IFD1'
  tag: number
  name: string
  /** ASCII as text; integers as numbers; rationals as "numerator/denominator". */
  value: ExifValue
}
export interface ExifResult {
  tags: ExifTag[]
  /** Set when the data ran past its end or an offset was invalid; tags read before that point are still listed. */
  truncated: boolean
  /** The photo contains a GPS block. */
  hasGps: boolean
}

const NAMES: Record<string, Record<number, string>> = {
  IFD0: {
    0x010e: 'Image description',
    0x010f: 'Camera make',
    0x0110: 'Camera model',
    0x0112: 'Orientation',
    0x011a: 'X resolution',
    0x011b: 'Y resolution',
    0x0128: 'Resolution unit',
    0x0131: 'Software',
    0x0132: 'Date and time',
    0x013b: 'Artist',
    0x8298: 'Copyright',
    0x0213: 'YCbCr positioning',
  },
  Exif: {
    0x829a: 'Exposure time',
    0x829d: 'F number',
    0x8822: 'Exposure program',
    0x8827: 'ISO speed',
    0x9003: 'Date taken',
    0x9004: 'Date digitised',
    0x9201: 'Shutter speed value',
    0x9202: 'Aperture value',
    0x9204: 'Exposure bias',
    0x9207: 'Metering mode',
    0x9209: 'Flash',
    0x920a: 'Focal length',
    0xa001: 'Colour space',
    0xa002: 'Pixel width',
    0xa003: 'Pixel height',
    0xa405: 'Focal length (35 mm)',
    0xa431: 'Body serial number',
    0xa434: 'Lens model',
    0xa433: 'Lens make',
    0xa430: 'Camera owner',
  },
  GPS: {
    0: 'GPS version',
    1: 'Latitude ref',
    2: 'Latitude',
    3: 'Longitude ref',
    4: 'Longitude',
    5: 'Altitude ref',
    6: 'Altitude',
    7: 'GPS time',
    0x1d: 'GPS date',
  },
}
NAMES.IFD1 = NAMES.IFD0 as Record<number, string>
// 0x8827 is "ISO speed ratings" in the EXIF 2.2 spec; the Pillow fixtures use that number

const SIZE: Record<number, number> = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  6: 1,
  7: 1,
  8: 2,
  9: 4,
  10: 8,
  11: 4,
  12: 8,
}
const MAX_TAGS = 600

/** Locate the TIFF block inside a JPEG (APP1 "Exif"), PNG (eXIf) or WebP (EXIF chunk) file. */
export function findTiff(b: Uint8Array): Uint8Array | null {
  const kind = sniffImage(b)
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const asc = (s: number, n: number) => String.fromCharCode(...Array.from(b.subarray(s, s + n)))
  if (kind === 'jpeg') {
    let i = 2
    while (i + 4 <= b.length) {
      if (b[i] !== 0xff) return null
      const m = b[i + 1] as number
      if (m === 0xff) {
        i++
        continue
      }
      if (m === 0xda || m === 0xd9) return null
      if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) {
        i += 2
        continue
      }
      const len = v.getUint16(i + 2)
      if (len < 2) return null
      if (m === 0xe1 && asc(i + 4, 6) === 'Exif\0\0')
        return b.subarray(i + 10, Math.min(b.length, i + 2 + len))
      i += 2 + len
    }
  } else if (kind === 'png') {
    let i = 8
    while (i + 12 <= b.length) {
      const len = v.getUint32(i)
      const type = asc(i + 4, 4)
      if (type === 'eXIf') return b.subarray(i + 8, Math.min(b.length, i + 8 + len))
      if (type === 'IDAT' || type === 'IEND') return null
      i += 12 + len
    }
  } else if (kind === 'webp') {
    let i = 12
    while (i + 8 <= b.length) {
      const type = asc(i, 4)
      const len = v.getUint32(i + 4, true)
      if (type === 'EXIF') {
        const s = i + 8
        return b.subarray(asc(s, 6) === 'Exif\0\0' ? s + 6 : s, Math.min(b.length, s + len))
      }
      i += 8 + len + (len & 1)
    }
  }
  return null
}

/** Read EXIF text fields from a TIFF block. Never throws. */
export function readExif(file: Uint8Array): ExifResult {
  const res: ExifResult = { tags: [], truncated: false, hasGps: false }
  const t = findTiff(file)
  if (!t || t.length < 8) return res
  const sig = String.fromCharCode(t[0] as number, t[1] as number)
  if (sig !== 'II' && sig !== 'MM') return res
  const le = sig === 'II'
  const v = new DataView(t.buffer, t.byteOffset, t.byteLength)
  const seen = new Set<number>()
  const readIfd = (offset: number, ifd: ExifTag['ifd'], depth: number) => {
    if (depth > 3 || seen.has(offset) || res.tags.length >= MAX_TAGS) return
    seen.add(offset)
    if (offset < 8 || offset + 2 > t.length) {
      res.truncated = true
      return
    }
    const count = v.getUint16(offset, le)
    for (let k = 0; k < count; k++) {
      const e = offset + 2 + k * 12
      if (e + 12 > t.length) {
        res.truncated = true
        return
      }
      if (res.tags.length >= MAX_TAGS) return
      const tag = v.getUint16(e, le)
      const type = v.getUint16(e + 2, le)
      const n = v.getUint32(e + 4, le)
      const unit = SIZE[type]
      if (!unit) continue
      const bytes = unit * n
      let at = e + 8
      if (bytes > 4) {
        at = v.getUint32(e + 8, le)
        if (at + bytes > t.length) {
          res.truncated = true
          continue
        }
      }
      if (ifd === 'IFD0' && tag === 0x8769) {
        readIfd(v.getUint32(e + 8, le), 'Exif', depth + 1)
        continue
      }
      if (ifd === 'IFD0' && tag === 0x8825) {
        res.hasGps = true
        readIfd(v.getUint32(e + 8, le), 'GPS', depth + 1)
        continue
      }
      if (tag === 0xa005 || tag === 0x927c) continue // interoperability pointer and MakerNote: not decoded
      const vals: (string | number)[] = []
      if (type === 2) {
        let s = ''
        for (let q = 0; q < n; q++) s += String.fromCharCode(t[at + q] as number)
        // text up to the first NUL, shown as UTF-8 where valid
        const raw = Uint8Array.from(Array.from({ length: n }, (_, q) => t[at + q] as number))
        const z = raw.indexOf(0)
        try {
          s = new TextDecoder('utf-8', { fatal: true }).decode(z >= 0 ? raw.subarray(0, z) : raw)
        } catch {
          // not valid UTF-8: many cameras write Latin-1 here although the standard says ASCII
          s = Array.from(z >= 0 ? raw.subarray(0, z) : raw, (c) =>
            c < 32 || c === 127 ? '?' : String.fromCharCode(c),
          ).join('')
        }
        res.tags.push({
          ifd,
          tag,
          name: NAMES[ifd]?.[tag] ?? `Tag 0x${tag.toString(16)}`,
          value: s,
        })
        continue
      }
      if (type === 7) continue // opaque bytes (UserComment, MakerNote ...) are not decoded
      const cap = Math.min(n, 64)
      for (let q = 0; q < cap; q++) {
        const p = at + q * unit
        if (type === 1 || type === 6)
          vals.push(type === 1 ? (t[p] as number) : (v.getInt8(p) as number))
        else if (type === 3) vals.push(v.getUint16(p, le))
        else if (type === 8) vals.push(v.getInt16(p, le))
        else if (type === 4) vals.push(v.getUint32(p, le))
        else if (type === 9) vals.push(v.getInt32(p, le))
        else if (type === 5) vals.push(`${v.getUint32(p, le)}/${v.getUint32(p + 4, le)}`)
        else if (type === 10) vals.push(`${v.getInt32(p, le)}/${v.getInt32(p + 4, le)}`)
        else if (type === 11) vals.push(v.getFloat32(p, le))
        else vals.push(v.getFloat64(p, le))
      }
      res.tags.push({
        ifd,
        tag,
        name: NAMES[ifd]?.[tag] ?? `Tag 0x${tag.toString(16)}`,
        value: vals.length === 1 ? (vals[0] as string | number) : vals,
      })
    }
    if (ifd === 'IFD0') {
      const next = offset + 2 + count * 12
      if (next + 4 <= t.length) {
        const n1 = v.getUint32(next, le)
        if (n1 !== 0) readIfd(n1, 'IFD1', depth + 1)
      }
    }
  }
  try {
    readIfd(v.getUint32(4, le), 'IFD0', 0)
  } catch {
    res.truncated = true
  }
  return res
}

const frac = (s: string | number): number => {
  if (typeof s === 'number') return s
  const [n, d] = s.split('/').map(Number) as [number, number]
  return d === 0 ? NaN : n / d
}

/** GPS coordinates as signed decimal degrees, or null when absent or invalid. */
export function gpsDecimal(r: ExifResult): { lat: number; lon: number } | null {
  const get = (tag: number) => r.tags.find((x) => x.ifd === 'GPS' && x.tag === tag)?.value
  const conv = (v: ExifValue | undefined, ref: ExifValue | undefined, neg: string) => {
    if (!Array.isArray(v) || v.length !== 3 || typeof ref !== 'string') return null
    const [d, m, s] = v.map(frac) as [number, number, number]
    const out = d + m / 60 + s / 3600
    return Number.isFinite(out) ? (ref.toUpperCase() === neg ? -out : out) : null
  }
  const lat = conv(get(2), get(1), 'S')
  const lon = conv(get(4), get(3), 'W')
  return lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180
    ? null
    : { lat, lon }
}

/** Human-readable text for a few common tags; other values are shown as stored. */
export function describe(tag: ExifTag): string {
  const v = tag.value
  if (tag.ifd === 'Exif' && tag.tag === 0x829a && typeof v === 'string') {
    const [n, d] = v.split('/').map(Number) as [number, number]
    return d && n && n / d < 1 && n === 1 ? `${v} s` : `${frac(v)} s`
  }
  if (tag.ifd === 'Exif' && tag.tag === 0x829d && typeof v === 'string')
    return `f/${+frac(v).toFixed(2)}`
  if (tag.ifd === 'Exif' && tag.tag === 0x920a && typeof v === 'string')
    return `${+frac(v).toFixed(2)} mm`
  if (tag.ifd === 'IFD0' && tag.tag === 0x0112 && typeof v === 'number')
    return (
      [
        '',
        'Normal',
        'Mirrored',
        'Rotated 180°',
        'Mirrored vertically',
        'Mirrored, rotated 90° left',
        'Rotated 90° right',
        'Mirrored, rotated 90° right',
        'Rotated 90° left',
      ][v] ?? String(v)
    )
  return Array.isArray(v) ? v.join(', ') : String(v)
}
