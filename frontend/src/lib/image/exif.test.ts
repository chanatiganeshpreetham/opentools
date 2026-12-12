// @vitest-environment node
import fx from './exif.fixtures.json'
import { describe as describeTag, findTiff, gpsDecimal, readExif } from './exif'
import { stripMetadata } from './metadata'
import { jpegWith } from './testutil'
import { TINY_JPEG } from '../pdf/testutil'

const hex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16))
const key = (t: { ifd: string; tag: number }) => `${t.ifd}:${t.tag}`

describe('EXIF reader against files written by Pillow (both byte orders)', () => {
  it('every tag Pillow wrote is read back field by field; nothing is invented', () => {
    for (const c of fx) {
      const r = readExif(hex(c.jpeg))
      const got = new Map(r.tags.map((t) => [key(t), t.value]))
      for (const w of c.want)
        expect(got.get(`${w.ifd}:${w.tag}`), `${c.little ? 'II' : 'MM'} ${w.ifd} ${w.tag}`).toEqual(
          w.value,
        )
      expect(r.truncated).toBe(false)
      expect(r.hasGps).toBe(c.want.some((w) => w.ifd === 'GPS'))
      // tags that were not written must not appear (only the written ones, plus Pillow's own pointers which we consume)
      const written = new Set(c.want.map((w) => `${w.ifd}:${w.tag}`))
      expect(r.tags.filter((t) => !written.has(key(t)))).toEqual([])
    }
  })
  it('GPS decimal degrees agree with Python Fraction arithmetic', () => {
    const c = fx.find((f) => f.want.some((w) => w.ifd === 'GPS')) as (typeof fx)[number]
    const r = readExif(hex(c.jpeg))
    const g = gpsDecimal(r) as { lat: number; lon: number }
    const w = (tag: number) =>
      c.want.find((x) => x.ifd === 'GPS' && x.tag === tag)?.value as string | string[]
    const f = (s: string) => Number(s.split('/')[0]) / Number(s.split('/')[1])
    const dd = (v: string[]) =>
      f(v[0] as string) + f(v[1] as string) / 60 + f(v[2] as string) / 3600
    expect(g.lat).toBeCloseTo((w(1) === 'S' ? -1 : 1) * dd(w(2) as string[]), 9)
    expect(g.lon).toBeCloseTo((w(3) === 'W' ? -1 : 1) * dd(w(4) as string[]), 9)
  })
})

describe('robustness and privacy interplay', () => {
  it('a file without EXIF, garbage and an empty array give no tags and no exception', () => {
    expect(readExif(TINY_JPEG).tags).toEqual([])
    expect(readExif(new Uint8Array()).tags).toEqual([])
    expect(readExif(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 4, 0x45])).tags).toEqual([])
    expect(findTiff(new Uint8Array(50))).toBeNull()
  })
  it('every truncation of a real file is handled without throwing, and cut files are flagged or partial', () => {
    const c = fx[0] as (typeof fx)[number]
    const b = hex(c.jpeg)
    const exifEnd = b.findIndex((v, i) => v === 0xff && b[i + 1] === 0xdb)
    for (let cut = 0; cut < exifEnd; cut += 3) {
      const r = readExif(b.subarray(0, cut))
      expect(r.tags.length).toBeLessThanOrEqual(c.want.length)
    }
    expect(
      readExif(b.subarray(0, exifEnd - 40)).truncated ||
        readExif(b.subarray(0, exifEnd - 40)).tags.length < c.want.length,
    ).toBe(true)
  })
  it('Remove metadata then view: no tags are left except the orientation we keep on request', () => {
    const c = fx[0] as (typeof fx)[number]
    const clean = stripMetadata(hex(c.jpeg), { keepOrientation: false }).bytes
    expect(readExif(clean).tags).toEqual([])
    const kept = readExif(stripMetadata(hex(c.jpeg)).bytes)
    expect(kept.tags.map((t) => t.name)).toEqual(['Orientation'])
    expect(kept.hasGps).toBe(false)
  })
  it('cannot loop forever on a self-referencing IFD, and reads a TIFF built with jpegWith', () => {
    const t = jpegWith({ exif: { orientation: 6 } })
    expect(readExif(t).tags.find((x) => x.name === 'Orientation')?.value).toBe(6)
    const evil = new Uint8Array([
      0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x69, 0x87, 4, 0, 1, 0, 0, 0, 8, 0, 0, 0, 8, 0, 0, 0,
    ])
    const png = new Uint8Array(8 + 12 + evil.length + 12)
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    new DataView(png.buffer).setUint32(8, evil.length)
    png.set([0x65, 0x58, 0x49, 0x66], 12)
    png.set(evil, 16)
    expect(readExif(png).tags.length).toBeLessThan(5)
  })
})

describe('describe', () => {
  it('formats common tags', () => {
    expect(describeTag({ ifd: 'Exif', tag: 0x829a, name: '', value: '1/250' })).toBe('1/250 s')
    expect(describeTag({ ifd: 'Exif', tag: 0x829a, name: '', value: '5/2' })).toBe('2.5 s')
    expect(describeTag({ ifd: 'Exif', tag: 0x829d, name: '', value: '28/10' })).toBe('f/2.8')
    expect(describeTag({ ifd: 'IFD0', tag: 0x0112, name: '', value: 6 })).toBe('Rotated 90° right')
    expect(describeTag({ ifd: 'GPS', tag: 2, name: '', value: ['1/1', '2/1'] })).toBe('1/1, 2/1')
  })
})
