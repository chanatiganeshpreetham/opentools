// @vitest-environment node
import fx from './blend.fixtures.json'
import { ANCHORS, blend, place, tile, type Anchor } from './watermark'

describe('blend against a Fraction implementation of source-over (80 random cases incl. transparency and clipping)', () => {
  it('every pixel equals the oracle', () => {
    const bad = fx.filter((c) => {
      const out = blend(
        { width: c.W, height: c.H, data: Uint8ClampedArray.from(c.base) },
        { width: c.w, height: c.h, data: Uint8ClampedArray.from(c.ov) },
        c.x,
        c.y,
        c.op,
      )
      return JSON.stringify(Array.from(out)) !== JSON.stringify(c.out)
    })
    expect(bad.slice(0, 2)).toEqual([])
  })
})

describe('blend properties', () => {
  const base = {
    width: 4,
    height: 4,
    data: Uint8ClampedArray.from({ length: 64 }, (_, i) => (i % 4 === 3 ? 255 : (i * 7) & 255)),
  }
  const mark = {
    width: 2,
    height: 2,
    data: Uint8ClampedArray.from([255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255]),
  }
  it('pixels outside the mark are byte-identical; the input is not modified', () => {
    const copy = Uint8ClampedArray.from(base.data)
    const out = blend(base, mark, 1, 1, 50)
    expect(Array.from(base.data)).toEqual(Array.from(copy))
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 4; x++) {
        const inside = x >= 1 && x <= 2 && y >= 1 && y <= 2
        const i = (y * 4 + x) * 4
        const same = [0, 1, 2, 3].every((k) => out[i + k] === base.data[i + k])
        expect(same, `${x},${y}`).toBe(!inside)
      }
  })
  it('100 percent over an opaque pixel gives the mark colour; a fully transparent mark changes nothing', () => {
    const out = blend(base, mark, 0, 0, 100)
    expect(Array.from(out.slice(0, 4))).toEqual([255, 0, 0, 255])
    const clear = { ...mark, data: new Uint8ClampedArray(16) }
    expect(Array.from(blend(base, clear, 0, 0, 100))).toEqual(Array.from(base.data))
  })
  it('rejects bad opacity; a mark entirely outside does nothing; tile covers the whole image', () => {
    for (const bad of [0, 101, 1.5, NaN])
      expect(() => blend(base, mark, 0, 0, bad)).toThrow(RangeError)
    expect(Array.from(blend(base, mark, 10, 10, 50))).toEqual(Array.from(base.data))
    const t = tile(
      { width: 6, height: 6, data: new Uint8ClampedArray(144).fill(255) },
      { width: 2, height: 2, data: Uint8ClampedArray.from(mark.data) },
      1,
      100,
    )
    const reds = Array.from({ length: 36 }, (_, i) => t[i * 4 + 1]).filter((g) => g === 0).length
    expect(reds).toBe(16) // marks at (0,0),(3,0),(0,3),(3,3), each 2x2
  })
})

describe('place', () => {
  it('computes all nine anchors with a margin; centres round down; large marks go negative (and get cut by blend)', () => {
    const W = 101
    const H = 51
    const w = 20
    const h = 10
    const expected: Record<Anchor, [number, number]> = {
      tl: [5, 5],
      tc: [40, 5],
      tr: [76, 5],
      ml: [5, 20],
      mc: [40, 20],
      mr: [76, 20],
      bl: [5, 36],
      bc: [40, 36],
      br: [76, 36],
    }
    for (const a of ANCHORS)
      expect(place(W, H, w, h, a, 5), a).toEqual({ x: expected[a][0], y: expected[a][1] })
    expect(place(10, 10, 30, 30, 'mc', 0)).toEqual({ x: -10, y: -10 })
  })
})
