// @vitest-environment node
import { converter, parse, wcagContrast } from 'culori'
import { DevError } from './errors'
import {
  contrastReport,
  contrastRatio,
  formatAll,
  inGamut,
  oklchToRgb,
  parseColor,
  rgbToHsl,
  rgbToHwb,
  rgbToOklch,
  type Rgb,
} from './color'

const fail = (fn: () => unknown): string => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  throw new Error('expected failure')
}
const rgb = (r: number, g: number, b: number, a = 1): Rgb => ({
  r: r / 255,
  g: g / 255,
  b: b / 255,
  a,
})
const close = (x: number, y: number, tol: number) =>
  expect(Math.abs(x - y)).toBeLessThanOrEqual(tol)

describe('parsing', () => {
  it.each([
    ['#fff', 'rgb(255 255 255)'],
    ['#FFFFFF', 'rgb(255 255 255)'],
    ['ffffff', 'rgb(255 255 255)'],
    ['#1d4ed8', 'rgb(29 78 216)'],
    ['#1d4ed880', 'rgb(29 78 216 / 0.502)'],
    ['#f008', 'rgb(255 0 0 / 0.533)'],
    ['rgb(29, 78, 216)', 'rgb(29 78 216)'],
    ['rgb(29 78 216)', 'rgb(29 78 216)'],
    ['rgba(29,78,216,0.5)', 'rgb(29 78 216 / 0.5)'],
    ['rgb(29 78 216 / 50%)', 'rgb(29 78 216 / 0.5)'],
    ['rgb(100% 0% 0%)', 'rgb(255 0 0)'],
    ['hsl(120 100% 50%)', 'rgb(0 255 0)'],
    ['hsl(240deg, 100%, 50%)', 'rgb(0 0 255)'],
    ['hsl(0.5turn 100% 50%)', 'rgb(0 255 255)'],
    ['hwb(0 0% 0%)', 'rgb(255 0 0)'],
    ['hwb(0 100% 100%)', 'rgb(128 128 128)'],
    ['oklch(100% 0 0)', 'rgb(255 255 255)'],
    ['oklch(0 0 0)', 'rgb(0 0 0)'],
    ['  #ABC  ', 'rgb(170 187 204)'],
  ])('%s', (input, rgbText) => {
    expect(formatAll(parseColor(input)).rgb).toBe(rgbText)
  })
  it.each([
    ['', 'Enter a colour'],
    ['#12', 'HEX'],
    ['#12345', 'HEX'],
    ['#ggg', 'HEX'],
    ['blue', 'HEX'],
    ['rgb(1 2)', 'wrong number'],
    ['rgb(1 2 3 4 5)', 'wrong number'],
    ['rgb(1, 2, x)', 'not a valid number'],
    ['hsl(1 2 3 / )', 'wrong number'],
    ['lab(50 0 0)', 'not supported'],
    ['rgb(1 2 3 / 4 5)', 'wrong number'],
  ])('rejects %j', (input, msg) => {
    expect(fail(() => parseColor(input))).toContain(msg)
  })
})

describe('conversions: CSS Color 4 reference values', () => {
  it('sRGB red is oklch(62.8% 0.2577 29.23)', () => {
    const o = rgbToOklch(rgb(255, 0, 0))
    close(o.l, 0.62796, 5e-4)
    close(o.c, 0.25768, 5e-4)
    close(o.h, 29.23, 0.05)
  })
  it('white has L=1 and no chroma; black has L=0', () => {
    const w = rgbToOklch(rgb(255, 255, 255))
    close(w.l, 1, 1e-4)
    close(w.c, 0, 1e-4)
    expect(rgbToOklch(rgb(0, 0, 0)).l).toBeCloseTo(0, 6)
  })
  it('hsl/hwb of known colours', () => {
    expect(rgbToHsl(rgb(255, 0, 0))).toEqual({ h: 0, s: 1, l: 0.5 })
    const teal = rgbToHsl(rgb(0, 128, 128))
    close(teal.h, 180, 1e-9)
    close(teal.l, 128 / 255 / 2, 1e-9)
    expect(rgbToHwb(rgb(255, 0, 0))).toEqual({ h: 0, w: 0, b: 0 })
    const gray = rgbToHwb(rgb(128, 128, 128))
    close(gray.w, 128 / 255, 1e-9)
  })
  it('out-of-gamut OKLCH is flagged and clipped, not silently wrong', () => {
    const c = parseColor('oklch(70% 0.4 150)')
    expect(inGamut(c)).toBe(false)
    const f = formatAll(c)
    expect(f.inGamut).toBe(false)
    expect(f.hex).toMatch(/^#[0-9a-f]{6}$/)
    expect(formatAll(parseColor('#1d4ed8')).inGamut).toBe(true)
  })
})

describe('independent oracle: culori 4.0.2 (dev dependency)', () => {
  const samples = [
    '#000000',
    '#ffffff',
    '#ff0000',
    '#00ff00',
    '#0000ff',
    '#1d4ed8',
    '#767676',
    '#f59e0b',
    '#a3e635',
    '#c026d3',
    '#0f172a',
    '#e2e8f0',
  ]
  const toOklch = converter('oklch')
  const toHsl = converter('hsl')
  const toHwb = converter('hwb')
  for (const hex of samples) {
    it(`${hex}: OKLCH, HSL and HWB match culori`, () => {
      const mine = parseColor(hex)
      const ref = parse(hex)
      const o = rgbToOklch(mine)
      const ro = toOklch(ref)
      close(o.l, ro.l ?? 0, 2e-4)
      close(o.c, ro.c ?? 0, 2e-4)
      if (o.c > 0.01) close(((o.h - (ro.h ?? 0) + 540) % 360) - 180, 0, 0.1)
      const h = rgbToHsl(mine)
      const rh = toHsl(ref)
      close(h.s, rh.s ?? 0, 1e-6)
      close(h.l, rh.l ?? 0, 1e-6)
      if (h.s > 0.01 && h.l > 0.01 && h.l < 0.99)
        close(((h.h - (rh.h ?? 0) + 540) % 360) - 180, 0, 1e-6)
      const w = rgbToHwb(mine)
      const rw = toHwb(ref)
      close(w.w, rw.w ?? 0, 1e-6)
      close(w.b, rw.b ?? 0, 1e-6)
    })
  }
  it('contrast ratio matches culori wcagContrast', () => {
    for (const a of samples)
      for (const b of samples) {
        close(contrastRatio(parseColor(a), parseColor(b)), wcagContrast(parse(a), parse(b)), 1e-3)
      }
  })
})

describe('round trips', () => {
  it('HEX -> OKLCH -> HEX returns the same colour for 1000 seeded random sRGB colours', () => {
    let seed = 7
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
    for (let i = 0; i < 1000; i++) {
      const c = rgb(Math.floor(rnd() * 256), Math.floor(rnd() * 256), Math.floor(rnd() * 256))
      const o = rgbToOklch(c)
      const back = oklchToRgb(o.l, o.c, o.h)
      const want = formatAll(c).hex
      expect(formatAll({ ...back, a: 1 }).hex).toBe(want)
    }
  })
  it('every string format parses back to the same HEX (HSL, HWB, RGB, OKLCH) with its displayed rounding', () => {
    for (const hex of [
      '#1d4ed8',
      '#f59e0b',
      '#767676',
      '#000000',
      '#ffffff',
      '#c026d3',
      '#01fe7a',
    ]) {
      const f = formatAll(parseColor(hex))
      for (const text of [f.rgb, f.hsl, f.hwb, f.oklch])
        expect(formatAll(parseColor(text)).hex, `${hex} via ${text}`).toBe(hex)
    }
  })
  it('alpha is preserved in output formats', () => {
    const f = formatAll(parseColor('rgb(10 20 30 / 0.25)'))
    expect(f.hex).toBe('#0a141e40')
    expect(f.hsl).toContain('/ 0.25')
    expect(f.oklch).toContain('/ 0.25')
  })
})

describe('WCAG contrast (W3C reference values)', () => {
  it('black on white is 21:1; identical colours are 1:1', () => {
    expect(contrastReport(parseColor('#000'), parseColor('#fff')).display).toBe('21.00')
    expect(contrastReport(parseColor('#abc'), parseColor('#abc')).display).toBe('1.00')
  })
  it('#767676 on white is the lightest grey passing AA (4.54:1); #777 fails (4.48:1)', () => {
    const pass = contrastReport(parseColor('#767676'), parseColor('#fff'))
    expect(pass.display).toBe('4.54')
    expect(pass.aaNormal).toBe(true)
    const fail = contrastReport(parseColor('#777777'), parseColor('#fff'))
    expect(fail.display).toBe('4.48')
    expect(fail.aaNormal).toBe(false)
    expect(fail.aaLarge).toBe(true)
  })
  it('is symmetric and AAA thresholds apply', () => {
    const a = parseColor('#595959')
    const w = parseColor('#fff')
    expect(contrastRatio(a, w)).toBeCloseTo(contrastRatio(w, a), 12)
    expect(contrastReport(a, w).aaaNormal).toBe(true) // 7.0:1
    expect(contrastReport(parseColor('#1d4ed8'), w).aaNormal).toBe(true)
  })
  it('never rounds a failing ratio up to a pass', () => {
    // Find a pair just under 4.5 and make sure the display cannot read "4.50" while aaNormal is false.
    for (let g = 0x70; g <= 0x80; g++) {
      const h = g.toString(16).padStart(2, '0')
      const r = contrastReport(parseColor(`#${h}${h}${h}`), parseColor('#fff'))
      if (!r.aaNormal) expect(Number(r.display)).toBeLessThan(4.5 + 1e-9)
      if (r.display === '4.50') expect(r.aaNormal).toBe(true)
    }
  })
})
