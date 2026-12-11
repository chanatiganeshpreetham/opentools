// Test helpers: build images carrying specific metadata. Only used by tests.
import { crc32, minimalTiff } from './metadata'
import { makePng, TINY_JPEG } from '../pdf/testutil'

const enc = new TextEncoder()
export const bytes = (s: string) => enc.encode(s)

export function cat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

/** TIFF block with an orientation tag and, optionally, a GPS IFD pointer. */
export function tiff(
  orientation: number,
  opts: { gps?: boolean; bigEndian?: boolean } = {},
): Uint8Array {
  const le = !opts.bigEndian
  const n = opts.gps ? 2 : 1
  const t = new Uint8Array(8 + 2 + 12 * n + 4 + (opts.gps ? 6 : 0))
  const v = new DataView(t.buffer)
  t.set(bytes(le ? 'II' : 'MM'), 0)
  v.setUint16(2, 42, le)
  v.setUint32(4, 8, le)
  v.setUint16(8, n, le)
  v.setUint16(10, 0x0112, le)
  v.setUint16(12, 3, le)
  v.setUint32(14, 1, le)
  v.setUint16(18, orientation, le)
  if (opts.gps) {
    v.setUint16(22, 0x8825, le)
    v.setUint16(24, 4, le)
    v.setUint32(26, 1, le)
    v.setUint32(30, 8 + 2 + 12 * n + 4, le)
  }
  return t
}

export function jpegSegment(marker: number, payload: Uint8Array): Uint8Array {
  const seg = new Uint8Array(4 + payload.length)
  seg[0] = 0xff
  seg[1] = marker
  new DataView(seg.buffer).setUint16(2, payload.length + 2)
  seg.set(payload, 4)
  return seg
}

export interface JpegMeta {
  exif?: { orientation: number; gps?: boolean; bigEndian?: boolean }
  xmp?: boolean
  comment?: string
  icc?: boolean
  iptc?: boolean
  mpf?: boolean
}

/** TINY_JPEG (1x1, starts with a JFIF APP0 segment) with extra metadata segments after APP0. */
export function jpegWith(meta: JpegMeta): Uint8Array {
  const app0End = 2 + 2 + (((TINY_JPEG[4] ?? 0) << 8) | (TINY_JPEG[5] ?? 0))
  const segs: Uint8Array[] = []
  if (meta.exif)
    segs.push(jpegSegment(0xe1, cat(bytes('Exif\0\0'), tiff(meta.exif.orientation, meta.exif))))
  if (meta.xmp)
    segs.push(
      jpegSegment(0xe1, bytes('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>secret</x:xmpmeta>')),
    )
  if (meta.icc)
    segs.push(jpegSegment(0xe2, cat(bytes('ICC_PROFILE\0'), new Uint8Array([1, 1, 9, 9, 9, 9]))))
  if (meta.mpf) segs.push(jpegSegment(0xe2, cat(bytes('MPF\0'), new Uint8Array(10))))
  if (meta.iptc) segs.push(jpegSegment(0xed, bytes('Photoshop 3.0\0iptc-secret')))
  if (meta.comment) segs.push(jpegSegment(0xfe, bytes(meta.comment)))
  return cat(TINY_JPEG.subarray(0, app0End), ...segs, TINY_JPEG.subarray(app0End))
}

export function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const v = new DataView(out.buffer)
  v.setUint32(0, data.length)
  out.set(bytes(type), 4)
  out.set(data, 8)
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

export interface PngMeta {
  text?: boolean
  time?: boolean
  xmp?: boolean
  exif?: { orientation: number; gps?: boolean }
  icc?: boolean
  phys?: boolean
}

/** Valid PNG with extra chunks inserted before IDAT. */
export function pngWith(meta: PngMeta, w = 4, h = 3): Uint8Array {
  const base = makePng(w, h)
  const ihdrEnd = 8 + 12 + 13
  const extra: Uint8Array[] = []
  if (meta.icc) extra.push(pngChunk('iCCP', cat(bytes('icc\0\0'), new Uint8Array([1, 2, 3]))))
  if (meta.phys)
    extra.push(pngChunk('pHYs', new Uint8Array([0, 0, 0x0b, 0x13, 0, 0, 0x0b, 0x13, 1])))
  if (meta.text) extra.push(pngChunk('tEXt', bytes('Author\0Secret Person')))
  if (meta.xmp)
    extra.push(
      pngChunk(
        'iTXt',
        cat(bytes('XML:com.adobe.xmp'), new Uint8Array([0, 0, 0, 0, 0]), bytes('<x/>')),
      ),
    )
  if (meta.time) extra.push(pngChunk('tIME', new Uint8Array([0x07, 0xe8, 1, 2, 3, 4, 5])))
  if (meta.exif) extra.push(pngChunk('eXIf', tiff(meta.exif.orientation, { gps: meta.exif.gps })))
  return cat(base.subarray(0, ihdrEnd), ...extra, base.subarray(ihdrEnd))
}

export function pngChunkTypes(b: Uint8Array): string[] {
  const out: string[] = []
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let i = 8
  while (i + 12 <= b.length) {
    out.push(String.fromCharCode(...b.subarray(i + 4, i + 8)))
    i += 12 + v.getUint32(i)
  }
  return out
}

/** Header-only PNG claiming the given size (no pixel data) for pixel-limit tests. */
export function pngHeaderOnly(w: number, h: number): Uint8Array {
  const ihdr = new Uint8Array(13)
  const v = new DataView(ihdr.buffer)
  v.setUint32(0, w)
  v.setUint32(4, h)
  ihdr[8] = 8
  ihdr[9] = 2
  return cat(
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
  )
}

function riffChunk(type: string, data: Uint8Array): Uint8Array {
  const h = new Uint8Array(8)
  h.set(bytes(type), 0)
  new DataView(h.buffer).setUint32(4, data.length, true)
  return cat(h, data, new Uint8Array(data.length & 1))
}

export interface WebpMeta {
  exif?: { orientation: number; gps?: boolean; prefix?: boolean }
  xmp?: boolean
  icc?: boolean
}

/** Structurally valid WebP container (VP8X + ICCP + fake VP8L payload + EXIF/XMP). Not decodable. */
export function webpWith(meta: WebpMeta, w = 8, h = 6): Uint8Array {
  const vp8x = new Uint8Array(10)
  vp8x[0] = (meta.icc ? 0x20 : 0) | (meta.exif ? 0x08 : 0) | (meta.xmp ? 0x04 : 0)
  vp8x[4] = (w - 1) & 0xff
  vp8x[7] = (h - 1) & 0xff
  const chunks: Uint8Array[] = [riffChunk('VP8X', vp8x)]
  if (meta.icc) chunks.push(riffChunk('ICCP', new Uint8Array([1, 2, 3, 4, 5])))
  const vp8l = new Uint8Array(9)
  vp8l[0] = 0x2f
  chunks.push(riffChunk('VP8L', vp8l))
  if (meta.exif) {
    const t = tiff(meta.exif.orientation, { gps: meta.exif.gps })
    chunks.push(riffChunk('EXIF', meta.exif.prefix ? cat(bytes('Exif\0\0'), t) : t))
  }
  if (meta.xmp) chunks.push(riffChunk('XMP ', bytes('<x:xmpmeta>secret</x:xmpmeta>')))
  const body = cat(...chunks)
  const head = new Uint8Array(12)
  head.set(bytes('RIFF'), 0)
  new DataView(head.buffer).setUint32(4, 4 + body.length, true)
  head.set(bytes('WEBP'), 8)
  return cat(head, body)
}

export function webpChunks(b: Uint8Array): { type: string; data: Uint8Array }[] {
  const out: { type: string; data: Uint8Array }[] = []
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let i = 12
  while (i + 8 <= b.length) {
    const len = v.getUint32(i + 4, true)
    out.push({
      type: String.fromCharCode(...b.subarray(i, i + 4)),
      data: b.subarray(i + 8, i + 8 + len),
    })
    i += 8 + len + (len & 1)
  }
  return out
}

export function indexOfBytes(hay: Uint8Array, needle: string): number {
  const n = bytes(needle)
  outer: for (let i = 0; i + n.length <= hay.length; i++) {
    for (let k = 0; k < n.length; k++) if (hay[i + k] !== n[k]) continue outer
    return i
  }
  return -1
}

export { minimalTiff }
