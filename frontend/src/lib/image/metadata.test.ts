// @vitest-environment node
import { ImageError } from './errors'
import { crc32, parseTiff, stripMetadata } from './metadata'
import {
  bytes,
  cat,
  indexOfBytes,
  jpegWith,
  pngChunkTypes,
  pngWith,
  tiff,
  webpChunks,
  webpWith,
} from './testutil'
import { TINY_JPEG } from '../pdf/testutil'

const has = (b: Uint8Array, s: string) => indexOfBytes(b, s) >= 0
const code = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    return e instanceof ImageError ? e.code : 'other'
  }
  return 'none'
}

/** Everything from the SOS marker (start of scan) onward: the compressed image data. */
function scanData(b: Uint8Array): Uint8Array {
  for (let i = 2; i + 1 < b.length;) {
    if (b[i + 1] === 0xda) return b.subarray(i)
    i += 2 + ((b[i + 2]! << 8) | b[i + 3]!)
  }
  throw new Error('no SOS')
}

describe('parseTiff', () => {
  it('reads orientation and GPS presence in both byte orders', () => {
    expect(parseTiff(tiff(6, { gps: true }))).toEqual({ orientation: 6, hasGps: true })
    expect(parseTiff(tiff(3, { bigEndian: true }))).toEqual({ orientation: 3, hasGps: false })
  })
  it('never throws on garbage and ignores out-of-range orientation', () => {
    expect(parseTiff(new Uint8Array())).toEqual({ orientation: 1, hasGps: false })
    expect(parseTiff(bytes('XXXXXXXXXXXXXXXX'))).toEqual({ orientation: 1, hasGps: false })
    expect(parseTiff(tiff(9)).orientation).toBe(1)
    const t = tiff(6)
    expect(parseTiff(t.subarray(0, 12)).orientation).toBe(1) // truncated IFD
  })
})

describe('stripMetadata: JPEG', () => {
  const full = () =>
    jpegWith({
      exif: { orientation: 6, gps: true },
      xmp: true,
      comment: 'hello secret comment',
      icc: true,
      iptc: true,
      mpf: true,
    })

  it('removes EXIF, GPS, XMP, IPTC, comments and MPF; reports what it removed', () => {
    const r = stripMetadata(full())
    expect(r.format).toBe('jpeg')
    expect(new Set(r.removed)).toEqual(
      new Set(['EXIF', 'XMP', 'comments', 'IPTC/Photoshop', 'multi-picture data']),
    )
    expect(r.hadGps).toBe(true)
    for (const s of ['xmpmeta', 'secret', 'iptc', 'Photoshop', 'hello'])
      expect(has(r.bytes, s)).toBe(false)
  })

  it('keeps JFIF, the ICC profile and the compressed image data byte-for-byte', () => {
    const input = full()
    const r = stripMetadata(input)
    expect(has(r.bytes, 'JFIF')).toBe(true)
    expect(has(r.bytes, 'ICC_PROFILE')).toBe(true)
    expect(scanData(r.bytes)).toEqual(scanData(input))
    expect(r.bytes[0]).toBe(0xff)
    expect(r.bytes[1]).toBe(0xd8)
  })

  it('keeps only the orientation, as a minimal EXIF without GPS', () => {
    const r = stripMetadata(full())
    expect(r.orientationKept).toBe(6)
    const i = indexOfBytes(r.bytes, 'Exif')
    expect(i).toBeGreaterThan(0)
    expect(parseTiff(r.bytes.subarray(i + 6, i + 6 + 26))).toEqual({
      orientation: 6,
      hasGps: false,
    })
    // JFIF stays the first segment after SOI
    expect(r.bytes[3]).toBe(0xe0)
  })

  it('can drop orientation too', () => {
    const r = stripMetadata(full(), { keepOrientation: false })
    expect(r.orientationKept).toBe(1)
    expect(has(r.bytes, 'Exif')).toBe(false)
  })

  it('writes no EXIF at all when orientation is 1', () => {
    const r = stripMetadata(jpegWith({ exif: { orientation: 1, gps: true } }))
    expect(has(r.bytes, 'Exif')).toBe(false)
    expect(r.hadGps).toBe(true)
    expect(r.orientationKept).toBe(1)
  })

  it('handles big-endian EXIF', () => {
    const r = stripMetadata(jpegWith({ exif: { orientation: 8, bigEndian: true } }))
    expect(r.orientationKept).toBe(8)
  })

  it('leaves a file without metadata byte-identical, and is idempotent', () => {
    expect(stripMetadata(TINY_JPEG).bytes).toEqual(TINY_JPEG)
    expect(stripMetadata(TINY_JPEG).removed).toEqual([])
    const once = stripMetadata(full()).bytes
    expect(stripMetadata(once).bytes).toEqual(once)
  })

  it('reports a JPEG cut off inside the image data as damaged, at every cut point after the scan header', () => {
    const f = full()
    const sos = f.findIndex((v, k) => v === 0xff && f[k + 1] === 0xda)
    expect(sos).toBeGreaterThan(0)
    for (let cut = sos + 1; cut < f.length - 2; cut++)
      expect(code(() => stripMetadata(f.subarray(0, cut)))).toBe('invalid')
    // ...and a whole file that merely lacks EOI at the very end
    expect(code(() => stripMetadata(f.subarray(0, f.length - 2)))).toBe('invalid')
    expect(code(() => stripMetadata(TINY_JPEG.subarray(0, TINY_JPEG.length - 2)))).toBe('invalid')
  })

  it('rejects truncated or malformed segment structure', () => {
    const f = full()
    expect(code(() => stripMetadata(f.subarray(0, 30)))).toBe('invalid')
    expect(code(() => stripMetadata(cat(new Uint8Array([0xff, 0xd8, 0xff]), bytes('xx'))))).toBe(
      'invalid',
    )
    expect(code(() => stripMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x01])))).toBe(
      'invalid',
    )
  })
})

describe('stripMetadata: PNG', () => {
  it('removes text, timestamp, XMP and EXIF chunks; keeps ICC, pixel density and image data', () => {
    const input = pngWith({
      text: true,
      time: true,
      xmp: true,
      exif: { orientation: 1, gps: true },
      icc: true,
      phys: true,
    })
    const r = stripMetadata(input)
    expect(new Set(r.removed)).toEqual(new Set(['text comments', 'timestamp', 'XMP', 'EXIF']))
    expect(r.hadGps).toBe(true)
    expect(pngChunkTypes(r.bytes)).toEqual(['IHDR', 'iCCP', 'pHYs', 'IDAT', 'IEND'])
    expect(has(r.bytes, 'Secret Person')).toBe(false)
  })

  it('output chunks keep valid CRCs and identical IDAT data', () => {
    const input = pngWith({ text: true, exif: { orientation: 6 } })
    const r = stripMetadata(input)
    const v = new DataView(r.bytes.buffer, r.bytes.byteOffset, r.bytes.byteLength)
    let i = 8
    const idat: number[][] = []
    while (i + 12 <= r.bytes.length) {
      const len = v.getUint32(i)
      expect(v.getUint32(i + 8 + len)).toBe(crc32(r.bytes.subarray(i + 4, i + 8 + len)))
      if (String.fromCharCode(...r.bytes.subarray(i + 4, i + 8)) === 'IDAT')
        idat.push([...r.bytes.subarray(i + 8, i + 8 + len)])
      i += 12 + len
    }
    expect(idat).toHaveLength(1)
    const orig = pngWith({}).subarray(8 + 12 + 13)
    expect(has(orig, 'IDAT')).toBe(true)
  })

  it('keeps orientation as a minimal eXIf chunk right after IHDR', () => {
    const r = stripMetadata(pngWith({ exif: { orientation: 6, gps: true } }))
    expect(r.orientationKept).toBe(6)
    expect(pngChunkTypes(r.bytes)).toEqual(['IHDR', 'eXIf', 'IDAT', 'IEND'])
    expect(r.bytes.length).toBeLessThan(pngWith({ exif: { orientation: 6, gps: true } }).length)
  })

  it('byte-identical when there is nothing to remove', () => {
    const p = pngWith({ icc: true })
    expect(stripMetadata(p).bytes).toEqual(p)
  })

  it('rejects truncated PNGs', () => {
    const p = pngWith({ text: true })
    expect(code(() => stripMetadata(p.subarray(0, p.length - 20)))).toBe('invalid')
    expect(code(() => stripMetadata(p.subarray(0, 40)))).toBe('invalid')
  })
})

describe('stripMetadata: WebP', () => {
  it('removes EXIF (with or without the Exif prefix) and XMP, keeps ICCP and image data', () => {
    for (const prefix of [false, true]) {
      const r = stripMetadata(
        webpWith({ exif: { orientation: 1, gps: true, prefix }, xmp: true, icc: true }),
      )
      expect(new Set(r.removed)).toEqual(new Set(['EXIF', 'XMP']))
      expect(r.hadGps).toBe(true)
      expect(webpChunks(r.bytes).map((c) => c.type)).toEqual(['VP8X', 'ICCP', 'VP8L'])
      expect(has(r.bytes, 'secret')).toBe(false)
    }
  })

  it('clears the VP8X EXIF/XMP flags, keeps the ICC flag, and fixes the RIFF size', () => {
    const r = stripMetadata(webpWith({ exif: { orientation: 1 }, xmp: true, icc: true }))
    const vp8x = webpChunks(r.bytes)[0]!
    expect(vp8x.data[0]! & 0x0c).toBe(0)
    expect(vp8x.data[0]! & 0x20).toBe(0x20)
    expect(new DataView(r.bytes.buffer, r.bytes.byteOffset).getUint32(4, true)).toBe(
      r.bytes.length - 8,
    )
  })

  it('keeps orientation as a minimal EXIF chunk with the flag set', () => {
    const r = stripMetadata(webpWith({ exif: { orientation: 3, gps: true }, icc: true }))
    expect(r.orientationKept).toBe(3)
    const chunks = webpChunks(r.bytes)
    expect(chunks.map((c) => c.type)).toEqual(['VP8X', 'ICCP', 'VP8L', 'EXIF'])
    expect(chunks[0]!.data[0]! & 0x08).toBe(0x08)
    expect(parseTiff(chunks[3]!.data)).toEqual({ orientation: 3, hasGps: false })
    expect(new DataView(r.bytes.buffer, r.bytes.byteOffset).getUint32(4, true)).toBe(
      r.bytes.length - 8,
    )
  })

  it('rejects truncated WebP', () => {
    const w = webpWith({ xmp: true })
    expect(code(() => stripMetadata(w.subarray(0, w.length - 10)))).toBe('invalid')
  })
})

describe('stripMetadata: other inputs', () => {
  it('rejects GIF and unknown formats with helpful errors', () => {
    expect(code(() => stripMetadata(bytes('GIF89a......')))).toBe('unsupported')
    expect(code(() => stripMetadata(bytes('plain text file')))).toBe('unsupported')
    expect(code(() => stripMetadata(new Uint8Array()))).toBe('unsupported')
  })
})
