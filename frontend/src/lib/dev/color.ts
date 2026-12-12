import { DevError } from './errors'

/** CSS colour conversion between HEX, RGB, HSL, HWB and OKLCH, plus WCAG 2.x contrast. */

export interface Rgb {
  /** sRGB channels as fractions; values may fall outside 0-1 for colours outside the sRGB gamut. */
  r: number
  g: number
  b: number
  a: number
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))

// ---------- parsing ----------

const NUM = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?`

function num(s: string): number {
  return Number(s)
}

function splitArgs(inner: string): string[] | null {
  // Modern "a b c / alpha" or legacy "a, b, c, alpha".
  const modern = inner.includes('/') || !inner.includes(',')
  const parts = modern
    ? inner.replace('/', ' / ').trim().split(/\s+/)
    : inner.split(',').map((s) => s.trim())
  if (modern) {
    const slash = parts.indexOf('/')
    if (slash !== -1) {
      if (slash !== 3 || parts.length !== 5) return null
      parts.splice(slash, 1)
    } else if (parts.length !== 3) return null
  } else if (parts.length !== 3 && parts.length !== 4) return null
  return parts
}

function alphaOf(s: string | undefined): number {
  if (s === undefined) return 1
  const m = new RegExp(`^(${NUM})(%?)$`, 'i').exec(s)
  if (!m) throw new DevError(`"${s}" is not a valid alpha value.`)
  return clamp01(m[2] ? num(m[1] as string) / 100 : num(m[1] as string))
}

function channel(s: string, max: number): number {
  const m = new RegExp(`^(${NUM})(%?)$`, 'i').exec(s)
  if (!m) throw new DevError(`"${s}" is not a valid number.`)
  return m[2] ? (num(m[1] as string) / 100) * max : num(m[1] as string)
}

function hue(s: string): number {
  const m = new RegExp(`^(${NUM})(deg|rad|grad|turn)?$`, 'i').exec(s)
  if (!m) throw new DevError(`"${s}" is not a valid hue.`)
  const v = num(m[1] as string)
  const u = (m[2] ?? 'deg').toLowerCase()
  const deg =
    u === 'rad' ? (v * 180) / Math.PI : u === 'grad' ? v * 0.9 : u === 'turn' ? v * 360 : v
  return ((deg % 360) + 360) % 360
}

function pct(s: string): number {
  const m = new RegExp(`^(${NUM})%?$`, 'i').exec(s)
  if (!m) throw new DevError(`"${s}" is not a valid percentage.`)
  return num(m[1] as string) / 100
}

export function parseColor(input: string): Rgb {
  const s = input.trim()
  if (s === '') throw new DevError('Enter a colour such as #1d4ed8 or rgb(29 78 216).')
  const hex = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s)
  if (hex && (s.startsWith('#') || /^[0-9a-f]{6}$/i.test(s))) {
    let h = hex[1] as string
    if (h.length <= 4) h = [...h].map((c) => c + c).join('')
    const v = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255
    return { r: v(0), g: v(2), b: v(4), a: h.length === 8 ? v(6) : 1 }
  }
  const fn = /^([a-z]+)\(\s*([^)]*)\)$/i.exec(s)
  if (!fn) throw new DevError('Use a HEX value or rgb(), hsl(), hwb() or oklch().')
  const name = (fn[1] as string).toLowerCase()
  const args = splitArgs(fn[2] as string)
  if (!args) throw new DevError(`The ${name}() value has the wrong number of parts.`)
  const [p1, p2, p3, p4] = args as [string, string, string, string | undefined]
  switch (name) {
    case 'rgb':
    case 'rgba':
      return {
        r: channel(p1, 255) / 255,
        g: channel(p2, 255) / 255,
        b: channel(p3, 255) / 255,
        a: alphaOf(p4),
      }
    case 'hsl':
    case 'hsla':
      return { ...hslToRgb(hue(p1), pct(p2), pct(p3)), a: alphaOf(p4) }
    case 'hwb':
      return { ...hwbToRgb(hue(p1), pct(p2), pct(p3)), a: alphaOf(p4) }
    case 'oklch': {
      const L = /%$/.test(p1) ? pct(p1) : num(p1)
      const C = /%$/.test(p2) ? pct(p2) * 0.4 : num(p2) // 100% chroma = 0.4 in CSS Color 4
      if (!Number.isFinite(L) || !Number.isFinite(C)) throw new DevError('Invalid OKLCH numbers.')
      return { ...oklchToRgb(L, Math.max(0, C), hue(p3)), a: alphaOf(p4) }
    }
    default:
      throw new DevError(`"${name}()" is not supported. Use rgb(), hsl(), hwb() or oklch().`)
  }
}

// ---------- conversions ----------

export function hslToRgb(h: number, s: number, l: number): Omit<Rgb, 'a'> {
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))
  }
  return { r: f(0), g: f(8), b: f(4) }
}

export function rgbToHsl({ r, g, b }: Rgb): { h: number; s: number; l: number } {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  let h = 0
  let s = 0
  if (d !== 0) {
    s = l === 0 || l === 1 ? 0 : (max - l) / Math.min(l, 1 - l)
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0)
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
  }
  return { h: (h + 360) % 360, s, l }
}

export function hwbToRgb(h: number, w: number, bl: number): Omit<Rgb, 'a'> {
  if (w + bl >= 1) {
    const gray = w / (w + bl)
    return { r: gray, g: gray, b: gray }
  }
  const rgb = hslToRgb(h, 1, 0.5)
  const k = 1 - w - bl
  return { r: rgb.r * k + w, g: rgb.g * k + w, b: rgb.b * k + w }
}

export function rgbToHwb(c: Rgb): { h: number; w: number; b: number } {
  const { h } = rgbToHsl(c)
  return { h, w: Math.min(c.r, c.g, c.b), b: 1 - Math.max(c.r, c.g, c.b) }
}

const toLinear = (c: number) => {
  const a = Math.abs(c)
  return Math.sign(c) * (a <= 0.04045 ? a / 12.92 : ((a + 0.055) / 1.055) ** 2.4)
}
const fromLinear = (c: number) => {
  const a = Math.abs(c)
  return Math.sign(c) * (a <= 0.0031308 ? a * 12.92 : 1.055 * a ** (1 / 2.4) - 0.055)
}

/** Oklab matrices from Bjorn Ottosson (the CSS Color 4 reference values). */
export function rgbToOklch({ r, g, b }: Rgb): { l: number; c: number; h: number } {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)] as [number, number, number]
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  const c = Math.hypot(A, B)
  const h = c < 1e-6 ? 0 : ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360
  return { l: L, c, h }
}

export function oklchToRgb(L: number, C: number, H: number): Omit<Rgb, 'a'> {
  const A = C * Math.cos((H * Math.PI) / 180)
  const B = C * Math.sin((H * Math.PI) / 180)
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
  return {
    r: fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  }
}

// ---------- formatting ----------

export const inGamut = (c: Rgb, eps = 1e-4) =>
  [c.r, c.g, c.b].every((v) => v >= -eps && v <= 1 + eps)

const byte = (v: number) => Math.round(clamp01(v) * 255)
const hex2 = (n: number) => n.toString(16).padStart(2, '0')
const trim = (n: number, dp: number) => String(Number(n.toFixed(dp)))

export interface Formats {
  hex: string
  rgb: string
  hsl: string
  hwb: string
  oklch: string
  inGamut: boolean
}

/** Formats a colour. Channels outside the sRGB gamut are clipped in HEX/RGB/HSL/HWB (and flagged). */
export function formatAll(c: Rgb): Formats {
  const clipped: Rgb = { r: clamp01(c.r), g: clamp01(c.g), b: clamp01(c.b), a: c.a }
  const [R, G, B] = [byte(c.r), byte(c.g), byte(c.b)]
  const alphaHex = c.a < 1 ? hex2(Math.round(c.a * 255)) : ''
  const alpha = c.a < 1 ? ` / ${trim(c.a, 3)}` : ''
  const hsl = rgbToHsl(clipped)
  const hwb = rgbToHwb(clipped)
  const ok = rgbToOklch(c)
  return {
    hex: `#${hex2(R)}${hex2(G)}${hex2(B)}${alphaHex}`,
    rgb: `rgb(${R} ${G} ${B}${alpha})`,
    hsl: `hsl(${trim(hsl.h, 1)} ${trim(hsl.s * 100, 1)}% ${trim(hsl.l * 100, 1)}%${alpha})`,
    hwb: `hwb(${trim(hwb.h, 1)} ${trim(hwb.w * 100, 1)}% ${trim(hwb.b * 100, 1)}%${alpha})`,
    oklch: `oklch(${trim(ok.l * 100, 3)}% ${trim(ok.c, 5)} ${trim(ok.h, 3)}${alpha})`,
    inGamut: inGamut(c),
  }
}

// ---------- WCAG contrast ----------

/** Relative luminance per WCAG 2.x (uses the 0.03928 threshold given in the specification). */
export function luminance({ r, g, b }: Rgb): number {
  const f = (v: number) => {
    const c = clamp01(v)
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

export interface ContrastReport {
  ratio: number
  /** Two decimals, rounded to nearest, except it never rounds up across a pass threshold (4.499 is not "4.50"). */
  display: string
  aaNormal: boolean
  aaLarge: boolean
  aaaNormal: boolean
  aaaLarge: boolean
}

function displayRatio(ratio: number): string {
  const nearest = Math.round(ratio * 100) / 100
  const crossed = [3, 4.5, 7].some((t) => nearest >= t && ratio < t)
  return (crossed ? Math.floor(ratio * 100) / 100 : nearest).toFixed(2)
}

export function contrastReport(fg: Rgb, bg: Rgb): ContrastReport {
  const ratio = contrastRatio(fg, bg)
  return {
    ratio,
    display: displayRatio(ratio),
    aaNormal: ratio >= 4.5,
    aaLarge: ratio >= 3,
    aaaNormal: ratio >= 7,
    aaaLarge: ratio >= 4.5,
  }
}
