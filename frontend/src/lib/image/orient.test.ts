// @vitest-environment node
import fx from './orient.fixtures.json'
import { buildIco, pngSize } from './ico'
import { orientAll, orientPixels, type Orient, type Pixels } from './orient'

const hex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16))
const toHex = (b: ArrayLike<number>) =>
  Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('')

describe('rotate and flip against Pillow transpose (300 cases)', () => {
  it('every operation gives identical pixels and size', () => {
    const bad = fx.orient.filter((c) => {
      const o = orientPixels({ width: c.w, height: c.h, data: hex(c.in) }, c.op as Orient)
      return o.width !== c.ow || o.height !== c.oh || toHex(o.data) !== c.out
    })
    expect(bad.slice(0, 2)).toEqual([])
  })
})

describe('orientation algebra', () => {
  const img = (w: number, h: number): Pixels => ({
    width: w,
    height: h,
    data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i * 37 + 11) & 255),
  })
  it('four quarter turns, two half turns and two flips are the identity', () => {
    const p = img(5, 3)
    const same = (q: Pixels) =>
      expect([q.width, q.height, toHex(q.data)]).toEqual([5, 3, toHex(p.data)])
    same(orientAll(p, ['rotate90', 'rotate90', 'rotate90', 'rotate90']))
    same(orientAll(p, ['rotate180', 'rotate180']))
    same(orientAll(p, ['flipH', 'flipH']))
    same(orientAll(p, ['flipV', 'flipV']))
    same(orientAll(p, ['rotate90', 'rotate270']))
  })
  it('swaps dimensions for quarter turns only; handles 1x1 and 1xN', () => {
    expect(orientPixels(img(5, 3), 'rotate90')).toMatchObject({ width: 3, height: 5 })
    expect(orientPixels(img(5, 3), 'flipH')).toMatchObject({ width: 5, height: 3 })
    expect(toHex(orientPixels(img(1, 1), 'rotate270').data)).toBe(toHex(img(1, 1).data))
    expect(orientPixels(img(1, 7), 'rotate90')).toMatchObject({ width: 7, height: 1 })
  })
  it('rejects data that does not match the size', () => {
    expect(() => orientPixels({ width: 2, height: 2, data: new Uint8Array(3) }, 'flipH')).toThrow(
      RangeError,
    )
  })
})

describe('buildIco against Pillow-written ICO files', () => {
  it('reproduces every file byte for byte, except the colour-planes field (Pillow writes 0, we write the specified 1)', () => {
    for (const f of fx.ico) {
      const ours = buildIco(f.entries.map((e) => ({ size: e.size, png: hex(e.png) })))
      const theirs = hex(f.file)
      expect(ours.length).toBe(theirs.length)
      const mask = (b: Uint8Array) => {
        const c = b.slice()
        for (let i = 0; i < f.entries.length; i++) {
          c[6 + 16 * i + 4] = 0
          c[6 + 16 * i + 5] = 0
        }
        return toHex(c)
      }
      expect(mask(ours)).toBe(mask(theirs))
      for (let i = 0; i < f.entries.length; i++) expect(ours[6 + 16 * i + 4]).toBe(1)
    }
  })
  it('entries point at intact PNGs of the declared size', () => {
    const f = fx.ico[3] as (typeof fx.ico)[number]
    const ico = buildIco(f.entries.map((e) => ({ size: e.size, png: hex(e.png) })))
    const v = new DataView(ico.buffer)
    for (let i = 0; i < f.entries.length; i++) {
      const len = v.getUint32(6 + 16 * i + 8, true)
      const off = v.getUint32(6 + 16 * i + 12, true)
      const dim = pngSize(ico.subarray(off, off + len))
      expect(dim).toEqual({
        width: (f.entries[i] as { size: number }).size,
        height: (f.entries[i] as { size: number }).size,
      })
    }
  })
  it('rejects empty lists, bad sizes, non-PNG data and size mismatches', () => {
    const png = hex((fx.ico[0] as { entries: { png: string }[] }).entries[0]?.png ?? '')
    expect(() => buildIco([])).toThrow(RangeError)
    expect(() => buildIco([{ size: 0, png }])).toThrow(RangeError)
    expect(() => buildIco([{ size: 257, png }])).toThrow(RangeError)
    expect(() => buildIco([{ size: 16.5, png }])).toThrow(RangeError)
    expect(() => buildIco([{ size: 16, png: new Uint8Array(40) }])).toThrow(/PNG/)
    expect(() => buildIco([{ size: 32, png }])).toThrow(/16x16/)
    expect(pngSize(new Uint8Array(3))).toBeNull()
  })
})
