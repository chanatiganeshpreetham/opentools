import { PdfError } from './errors'

export type ImageKind = 'jpeg' | 'png' | 'webp' | 'gif'

export function sniffImage(b: Uint8Array): ImageKind | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg'
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)
    return 'png'
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'webp'
  if (b.length >= 6 && (ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a')) return 'gif'
  return null
}

function ascii(b: Uint8Array, s: number, e: number): string {
  return String.fromCharCode(...b.slice(s, e))
}

/** Read pixel dimensions from PNG (IHDR) or JPEG (SOF) headers without decoding the image. */
export function imageSize(b: Uint8Array): { width: number; height: number } {
  const kind = sniffImage(b)
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (kind === 'png' && b.length >= 24) return { width: v.getUint32(16), height: v.getUint32(20) }
  if (kind === 'jpeg') {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i++
        continue
      }
      const marker = b[i + 1] ?? 0
      if (marker === 0xff) {
        i++
        continue
      }
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
        i += 2
        continue
      }
      const len = v.getUint16(i + 2)
      const isSof =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
      if (isSof) return { height: v.getUint16(i + 5), width: v.getUint16(i + 7) }
      i += 2 + len
    }
  }
  throw new PdfError('invalid', 'Could not read the image dimensions. The file may be damaged.')
}

/** EXIF orientation (1-8) of a JPEG, or 1 when absent or unreadable. */
export function jpegOrientation(b: Uint8Array): number {
  if (sniffImage(b) !== 'jpeg') return 1
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let i = 2
  while (i + 4 < b.length) {
    if (b[i] !== 0xff) return 1
    const marker = b[i + 1] ?? 0
    if (marker === 0xda || marker === 0xd9) return 1
    const len = v.getUint16(i + 2)
    if (marker === 0xe1 && ascii(b, i + 4, i + 8) === 'Exif' && i + 10 + 8 <= b.length) {
      const t = i + 10 // TIFF header
      const little = ascii(b, t, t + 2) === 'II'
      if (!little && ascii(b, t, t + 2) !== 'MM') return 1
      const ifd = t + v.getUint32(t + 4, little)
      if (ifd + 2 > b.length) return 1
      const count = v.getUint16(ifd, little)
      for (let k = 0; k < count; k++) {
        const e = ifd + 2 + k * 12
        if (e + 12 > b.length) return 1
        if (v.getUint16(e, little) === 0x0112) {
          const o = v.getUint16(e + 8, little)
          return o >= 1 && o <= 8 ? o : 1
        }
      }
      return 1
    }
    i += 2 + len
  }
  return 1
}
