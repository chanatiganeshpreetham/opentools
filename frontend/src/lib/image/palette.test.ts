// @vitest-environment node
import { contrast, luminance, palette, toHex } from './palette'

function image(
  parts: { rgb: [number, number, number]; px: number; a?: number }[],
): Uint8ClampedArray {
  const n = parts.reduce((s, p) => s + p.px, 0)
  const d = new Uint8ClampedArray(n * 4)
  let o = 0
  for (const p of parts)
    for (let i = 0; i < p.px; i++) {
      d.set([...p.rgb, p.a ?? 255], o)
      o += 4
    }
  return d
}
const near = (a: [number, number, number], b: [number, number, number], t = 3) =>
  a.every((v, i) => Math.abs(v - b[i]!) <= t)

describe('palette', () => {
  it('finds three flat colours and their proportions within 2 percentage points', () => {
    const red: [number, number, number] = [220, 30, 30]
    const green: [number, number, number] = [20, 160, 60]
    const blue: [number, number, number] = [30, 40, 200]
    const r = palette(
      image([
        { rgb: red, px: 5000 },
        { rgb: green, px: 3000 },
        { rgb: blue, px: 2000 },
      ]),
      3,
    )
    expect(r.map((c) => c.hex)).toEqual([toHex(red), toHex(green), toHex(blue)])
    expect(r.map((c) => Math.round(c.share * 100))).toEqual([50, 30, 20])
    for (const [c, e] of [
      [r[0]!, 0.5],
      [r[1]!, 0.3],
      [r[2]!, 0.2],
    ] as const)
      expect(Math.abs(c.share - e)).toBeLessThan(0.02)
  })
  it('noisy areas still come back within quantisation tolerance', () => {
    let seed = 7
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff - 0.5) * 16
    const base: [number, number, number][] = [
      [200, 40, 40],
      [40, 200, 40],
      [40, 40, 200],
    ]
    const d = new Uint8ClampedArray(9000 * 4)
    for (let i = 0; i < 9000; i++) {
      const c = base[Math.floor(i / 3000)]!
      d.set([c[0] + rnd(), c[1] + rnd(), c[2] + rnd(), 255], i * 4)
    }
    const r = palette(d, 3)
    for (const b of base) expect(r.some((c) => near(c.rgb, b, 6))).toBe(true)
    for (const c of r) expect(Math.abs(c.share - 1 / 3)).toBeLessThan(0.02)
  })
  it('ignores transparent pixels, handles a single colour, empty images and fewer colours than asked', () => {
    expect(palette(image([{ rgb: [9, 9, 9], px: 100, a: 0 }]), 3)).toEqual([])
    expect(palette(new Uint8ClampedArray(0), 3)).toEqual([])
    const one = palette(image([{ rgb: [10, 20, 30], px: 50 }]), 5)
    expect(one).toHaveLength(1)
    expect(one[0]).toMatchObject({ hex: '#0a141e', share: 1 })
    expect(
      palette(
        image([
          { rgb: [255, 0, 0], px: 10 },
          { rgb: [0, 0, 255], px: 10, a: 0 },
        ]),
        2,
      ),
    ).toHaveLength(1)
  })
  it('is deterministic and respects the sample cap', () => {
    const d = image([
      { rgb: [250, 0, 0], px: 90_000 },
      { rgb: [0, 0, 250], px: 90_000 },
    ])
    expect(palette(d, 2)).toEqual(palette(d, 2))
    const r = palette(d, 2, 1000)
    expect(r.map((c) => c.hex).sort()).toEqual(['#0000fa', '#fa0000'])
    expect(() => palette(d, 0)).toThrow(RangeError)
    expect(() => palette(d, 17)).toThrow(RangeError)
  })
  it('WCAG contrast: black on white is 21, white on white 1, and the known mid-grey value', () => {
    expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 10)
    expect(contrast([255, 255, 255], [255, 255, 255])).toBeCloseTo(1, 10)
    expect(luminance([255, 255, 255])).toBeCloseTo(1, 10)
    expect(contrast([119, 119, 119], [255, 255, 255])).toBeCloseTo(4.48, 2) // #777 on white is the well-known just-failing AA grey
    expect(contrast([118, 118, 118], [255, 255, 255])).toBeGreaterThan(4.5) // #767676 passes
  })
})
