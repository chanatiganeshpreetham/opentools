import { rng } from '../../geometry/testSpecs'
import { centreColour, estimateColour } from './colour'

type RGB = [number, number, number]
const hexOf = (c: RGB) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`
const parse = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB

/** Antialiased strokes on a background: 4x4 supersampling per pixel, so edge pixels are real blends. */
function raster(
  w: number,
  h: number,
  bg: RGB,
  fg: RGB,
  strokes: { x: number; y: number; len: number; t: number; vertical: boolean }[],
) {
  const data = new Uint8ClampedArray(w * h * 4)
  const S = 4
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      let hit = 0
      for (let sy = 0; sy < S; sy++)
        for (let sx = 0; sx < S; sx++) {
          const x = px + (sx + 0.5) / S
          const y = py + (sy + 0.5) / S
          for (const s of strokes) {
            const inX = s.vertical ? x >= s.x && x < s.x + s.t : x >= s.x && x < s.x + s.len
            const inY = s.vertical ? y >= s.y && y < s.y + s.len : y >= s.y && y < s.y + s.t
            if (inX && inY) {
              hit++
              break
            }
          }
        }
      const a = hit / (S * S)
      const i = (py * w + px) * 4
      for (let c = 0; c < 3; c++) data[i + c] = Math.round(bg[c]! * (1 - a) + fg[c]! * a)
      data[i + 3] = 255
    }
  return data
}

const BGS: RGB[] = [
  [255, 255, 255],
  [20, 30, 60],
  [255, 250, 205],
  [128, 128, 128],
  [0, 0, 0],
]
const FGS: RGB[] = [
  [0, 0, 0],
  [220, 30, 30],
  [0, 128, 0],
  [30, 60, 200],
  [240, 240, 240],
  [255, 165, 0],
  [90, 90, 90],
  [26, 26, 26],
  [255, 255, 255],
]

function trial(r: () => number, t: number) {
  const bg = BGS[Math.floor(r() * BGS.length)]!
  let fg = FGS[Math.floor(r() * FGS.length)]!
  // keep a clear difference between text and background
  if (Math.max(...fg.map((v, i) => Math.abs(v - bg[i]!))) < 90)
    fg = bg[0] > 128 ? [0, 0, 0] : [255, 255, 255]
  const w = 60
  const h = 24
  const strokes = []
  const n = 4 + Math.floor(r() * 6)
  for (let i = 0; i < n; i++) {
    const vertical = r() < 0.5
    strokes.push({ x: 6 + r() * 40, y: 6 + r() * 10, len: 6 + r() * 8, t, vertical })
  }
  const data = raster(w, h, bg, fg, strokes)
  const est = estimateColour(data, w, h)
  const got = parse(est.hex)
  return { est, err: Math.max(...got.map((v, i) => Math.abs(v - fg[i]!))), fg, bg }
}

describe('text colour estimation on generated rasters', () => {
  it('stroke 2 px or thicker: worst per-channel error within 4 over 300 random rasters', () => {
    const r = rng(77)
    let worst = 0
    for (let i = 0; i < 300; i++) {
      const t = trial(r, 2 + r() * 2)
      expect(t.est.confident).toBe(true)
      worst = Math.max(worst, t.err)
    }
    console.log(
      `colour estimate, strokes >= 2 px: worst per-channel error ${worst} of 255 over 300 rasters`,
    )
    expect(worst).toBeLessThanOrEqual(4)
  })

  it('thin strokes (1.2 to 2 px, no pixel fully covered in some cases): error bounded and reported', () => {
    const r = rng(78)
    let worst = 0
    for (let i = 0; i < 300; i++) {
      const t = trial(r, 1.2 + r() * 0.8)
      expect(t.est.confident).toBe(true)
      worst = Math.max(worst, t.err)
    }
    console.log(
      `colour estimate, strokes 1.2-2 px: worst per-channel error ${worst} of 255 over 300 rasters`,
    )
    expect(worst).toBeLessThanOrEqual(60)
  })

  it('one darker hot pixel does not win (mode of the core, not the single darkest)', () => {
    const data = raster(
      60,
      24,
      [255, 255, 255],
      [200, 30, 30],
      [{ x: 10, y: 8, len: 30, t: 3, vertical: false }],
    )
    const i = (12 * 60 + 50) * 4
    data[i] = 0
    data[i + 1] = 0
    data[i + 2] = 0
    const e = estimateColour(data, 60, 24)
    expect(parse(e.hex)).toEqual([200, 30, 30])
  })

  it('no text: not confident, black returned; flat, tiny and empty inputs do not throw', () => {
    const flat = raster(40, 20, [255, 255, 255], [0, 0, 0], [])
    expect(estimateColour(flat, 40, 20)).toMatchObject({ hex: '#000000', confident: false })
    expect(estimateColour(new Uint8ClampedArray(0), 0, 0).confident).toBe(false)
    expect(estimateColour(new Uint8ClampedArray(4), 1, 1).confident).toBe(false)
    expect(estimateColour(new Uint8ClampedArray(10), 40, 20).confident).toBe(false)
  })

  it('light text on a dark background and text on a coloured background', () => {
    const a = estimateColour(
      raster(
        60,
        24,
        [20, 30, 60],
        [240, 240, 240],
        [{ x: 8, y: 8, len: 40, t: 3, vertical: false }],
      ),
      60,
      24,
    )
    expect(a.hex).toBe(hexOf([240, 240, 240]))
    const b = estimateColour(
      raster(
        60,
        24,
        [255, 250, 205],
        [30, 60, 200],
        [{ x: 8, y: 8, len: 40, t: 3, vertical: false }],
      ),
      60,
      24,
    )
    expect(b.hex).toBe(hexOf([30, 60, 200]))
  })

  it('pixel pick returns the colour at the centre', () => {
    const d = raster(10, 10, [10, 200, 30], [10, 200, 30], [])
    expect(centreColour(d, 10, 10)).toBe('#0ac81e')
    expect(centreColour(new Uint8ClampedArray(0), 0, 0)).toBe('#000000')
  })
})
