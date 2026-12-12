import { DevError } from './errors'

/** An exact rational number. Denominator is always positive. */
export interface Rat {
  n: bigint
  d: bigint
}

const gcd = (a: bigint, b: bigint): bigint => {
  let x = a < 0n ? -a : a
  let y = b < 0n ? -b : b
  while (y) [x, y] = [y, x % y]
  return x
}
export const rat = (n: bigint, d = 1n): Rat => {
  if (d === 0n) throw new DevError('Division by zero.')
  const s = d < 0n ? -1n : 1n
  const g = gcd(n, d) || 1n
  return { n: (s * n) / g, d: (s * d) / g }
}
const mul = (a: Rat, b: Rat) => rat(a.n * b.n, a.d * b.d)
const div = (a: Rat, b: Rat) => rat(a.n * b.d, a.d * b.n)
const add = (a: Rat, b: Rat) => rat(a.n * b.d + b.n * a.d, a.d * b.d)
const sub = (a: Rat, b: Rat) => rat(a.n * b.d - b.n * a.d, a.d * b.d)

const BAD_NUMBER =
  'Could not read this number. Use 12.5 or 12,5 for decimals, 1,234.5 for thousands.'
const SPACES = /[ \u00a0\u202f]/g

/** True when `s` is digits in valid thousands groups separated by `sep`: 1,234 / 12,345,678. */
const grouped = (s: string, sep: string): boolean => {
  const g = s.split(sep)
  return (
    g.length > 1 && /^[1-9]\d{0,2}$/.test(g[0] ?? '') && g.slice(1).every((x) => /^\d{3}$/.test(x))
  )
}

/**
 * Normalises the digits part (no sign, no exponent) to use "." as the only separator, or throws.
 * Rules (never guess):
 * - underscores are ignored;
 * - if both "," and "." appear, the LAST one is the decimal mark and the earlier ones must be one
 *   kind of valid thousands separator (1,234.56 and 1.234,56 are fine; 1,2,3.4 is not);
 * - spaces (also no-break) may group thousands in the same way (1 234,5);
 * - a lone "," or "." is a decimal mark (1,5 = 1.5), except "d,ddd" (1,234) which is ambiguous and
 *   rejected; repeated identical separators must be valid thousands groups (1,234,567);
 * - anything else is rejected with a message.
 */
function normaliseSeparators(raw: string): string {
  const t = raw.replace(/_/g, '').trim()
  if (!/^[\d,. \u00a0\u202f]+$/.test(t) || !/[,. \u00a0\u202f]/.test(t)) return t
  const bad = () => new DevError(BAD_NUMBER)
  const spaced = SPACES.test(t)
  const noSpace = t.replace(SPACES, '')
  const ambiguous = () =>
    new DevError(
      `"${raw.trim()}" could mean ${noSpace.replace(',', '.')} or ${noSpace.replace(',', '')}. Write it without the comma.`,
    )
  const cut = (dec: string) => {
    const at = noSpace.lastIndexOf(dec)
    return [noSpace.slice(0, at), noSpace.slice(at + 1)] as const
  }
  const hasComma = t.includes(',')
  const hasDot = t.includes('.')
  const spaceSep = spaced ? ((t.match(SPACES)?.[0] ?? ' ') as string) : ''
  if (spaced && new Set(t.match(SPACES)).size > 1) throw bad()
  // Integer part checker: digits only, or valid groups using exactly one separator kind.
  const intPart = (s: string, groupSep: string | null): string => {
    if (/^\d*$/.test(s)) {
      if (spaced) throw bad() // spaces only allowed as valid groups
      return s
    }
    const sep = groupSep ?? (spaced ? spaceSep : ',')
    if (!grouped(s, sep)) throw bad()
    return s.split(sep).join('')
  }
  if (hasComma && hasDot) {
    const dec = t.lastIndexOf('.') > t.lastIndexOf(',') ? '.' : ','
    const group = dec === '.' ? ',' : '.'
    const [i, f] = cut(dec)
    if (spaced || !/^\d*$/.test(f) || i.includes(dec) || !i.includes(group)) throw bad()
    return `${intPart(i, group)}.${f}`
  }
  const dec = hasComma ? ',' : hasDot ? '.' : ''
  if (dec) {
    const n = noSpace.split(dec).length - 1
    if (n === 1) {
      const [i, f] = cut(dec)
      if (!/^\d*$/.test(f)) throw bad()
      // "1 234,5": spaces group the integer part; "1,234": ambiguous.
      if (spaced) return `${intPart(t.slice(0, t.lastIndexOf(dec)), spaceSep)}.${f}`
      if (dec === ',' && /^[1-9]\d{0,2}$/.test(i) && /^\d{3}$/.test(f)) throw ambiguous()
      return `${i}.${f}`
    }
    if (spaced) throw bad()
    return intPart(noSpace, dec)
  }
  return intPart(t, spaceSep)
}

/** Exact rational from a decimal literal such as "-12.5", "1e-3", ".5", "1,5" or "1.234,56". */
export function parseDecimal(text: string): Rat {
  const parts = /^\s*([+-]?)([^eE]*)((?:[eE][+-]?\d+)?)\s*$/.exec(text)
  if (!parts) throw new DevError('Enter a number such as 12.5 or 1e-3.')
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(
    `${parts[1]}${normaliseSeparators((parts[2] ?? '').trim())}${parts[3]}`,
  )
  if (!m || ((m[2] ?? '') === '' && (m[3] ?? '') === ''))
    throw new DevError('Enter a number such as 12.5 or 1e-3.')
  const [, sign, ip = '', fp = '', ex = '0'] = m
  const exp = Number(ex)
  if (!Number.isSafeInteger(exp) || Math.abs(exp) > 400)
    throw new DevError('The exponent is too large.')
  if (ip.length + fp.length > 400) throw new DevError('The number has too many digits.')
  let r = rat(BigInt(ip + fp || '0') * (sign === '-' ? -1n : 1n), 10n ** BigInt(fp.length))
  r = exp >= 0 ? mul(r, rat(10n ** BigInt(exp))) : div(r, rat(10n ** BigInt(-exp)))
  return r
}

/** Round half away from zero to `digits` decimals; trailing zeros are trimmed. */
export function formatRat(r: Rat, digits: number): string {
  const scale = 10n ** BigInt(digits)
  const neg = r.n < 0n
  const absN = neg ? -r.n : r.n
  const q = (absN * scale * 2n + r.d) / (r.d * 2n) // floor((absN*scale)/d + 1/2)
  const neg0 = neg && q !== 0n
  const s = q.toString().padStart(digits + 1, '0')
  const int = s.slice(0, s.length - digits)
  const frac = s.slice(s.length - digits).replace(/0+$/, '')
  return `${neg0 ? '-' : ''}${int}${frac ? '.' + frac : ''}`
}

export const fractionText = (r: Rat) => (r.d === 1n ? r.n.toString() : `${r.n}/${r.d}`)

export interface Unit {
  id: string
  label: string
  /** Multiplier to the category's base unit (exact). Not used for temperature. */
  f: Rat
}
export interface Category {
  id: string
  label: string
  base: string
  units: Unit[]
}

const D = (s: string) => parseDecimal(s)
const u = (id: string, label: string, f: string | Rat): Unit => ({
  id,
  label,
  f: typeof f === 'string' ? D(f) : f,
})
const R = (a: string, b: string) => div(D(a), D(b))

const INCH = D('0.0254')
const LB = D('0.45359237')
const GAL_L = D('3.785411784') // US liquid gallon in litres (231 cubic inches)
const LBF = mul(LB, D('9.80665')) // newtons

export const CATEGORIES: Category[] = [
  {
    id: 'length',
    label: 'Length',
    base: 'metre',
    units: [
      u('mm', 'millimetre (mm)', '0.001'),
      u('cm', 'centimetre (cm)', '0.01'),
      u('m', 'metre (m)', '1'),
      u('km', 'kilometre (km)', '1000'),
      u('in', 'inch (in)', INCH),
      u('ft', 'foot (ft)', mul(INCH, rat(12n))),
      u('yd', 'yard (yd)', mul(INCH, rat(36n))),
      u('mi', 'mile (mi)', mul(INCH, rat(63360n))),
      u('nmi', 'nautical mile', '1852'),
    ],
  },
  {
    id: 'mass',
    label: 'Mass',
    base: 'kilogram',
    units: [
      u('mg', 'milligram (mg)', '0.000001'),
      u('g', 'gram (g)', '0.001'),
      u('kg', 'kilogram (kg)', '1'),
      u('t', 'tonne (t)', '1000'),
      u('oz', 'ounce (oz)', div(LB, rat(16n))),
      u('lb', 'pound (lb)', LB),
      u('st', 'stone (st)', mul(LB, rat(14n))),
    ],
  },
  {
    id: 'area',
    label: 'Area',
    base: 'square metre',
    units: [
      u('mm2', 'square millimetre', '0.000001'),
      u('cm2', 'square centimetre', '0.0001'),
      u('m2', 'square metre', '1'),
      u('ha', 'hectare (ha)', '10000'),
      u('km2', 'square kilometre', '1000000'),
      u('in2', 'square inch', mul(INCH, INCH)),
      u('ft2', 'square foot', mul(mul(INCH, rat(12n)), mul(INCH, rat(12n)))),
      u('ac', 'acre', mul(mul(INCH, rat(12n)), mul(mul(INCH, rat(12n)), rat(43560n)))),
      u('mi2', 'square mile', mul(mul(INCH, rat(63360n)), mul(INCH, rat(63360n)))),
    ],
  },
  {
    id: 'volume',
    label: 'Volume',
    base: 'litre',
    units: [
      u('ml', 'millilitre (mL)', '0.001'),
      u('l', 'litre (L)', '1'),
      u('m3', 'cubic metre', '1000'),
      u('tsp', 'teaspoon (US)', div(GAL_L, rat(768n))),
      u('tbsp', 'tablespoon (US)', div(GAL_L, rat(256n))),
      u('floz', 'fluid ounce (US)', div(GAL_L, rat(128n))),
      u('cup', 'cup (US)', div(GAL_L, rat(16n))),
      u('pt', 'pint (US)', div(GAL_L, rat(8n))),
      u('qt', 'quart (US)', div(GAL_L, rat(4n))),
      u('gal', 'gallon (US)', GAL_L),
    ],
  },
  {
    id: 'speed',
    label: 'Speed',
    base: 'metre per second',
    units: [
      u('ms', 'metre/second', '1'),
      u('kmh', 'kilometre/hour', R('1000', '3600')),
      u('mph', 'mile/hour', div(mul(INCH, rat(63360n)), rat(3600n))),
      u('kn', 'knot', R('1852', '3600')),
      u('fts', 'foot/second', mul(INCH, rat(12n))),
    ],
  },
  {
    id: 'time',
    label: 'Time',
    base: 'second',
    units: [
      u('msec', 'millisecond', '0.001'),
      u('s', 'second', '1'),
      u('min', 'minute', '60'),
      u('h', 'hour', '3600'),
      u('d', 'day', '86400'),
      u('wk', 'week', '604800'),
    ],
  },
  {
    id: 'data',
    label: 'Data size',
    base: 'byte',
    units: [
      u('bit', 'bit', R('1', '8')),
      u('B', 'byte (B)', '1'),
      u('kB', 'kilobyte (kB, 1000 B)', '1000'),
      u('MB', 'megabyte (MB)', '1000000'),
      u('GB', 'gigabyte (GB)', '1000000000'),
      u('TB', 'terabyte (TB)', '1000000000000'),
      u('KiB', 'kibibyte (KiB, 1024 B)', '1024'),
      u('MiB', 'mebibyte (MiB)', '1048576'),
      u('GiB', 'gibibyte (GiB)', '1073741824'),
      u('TiB', 'tebibyte (TiB)', '1099511627776'),
    ],
  },
  {
    id: 'pressure',
    label: 'Pressure',
    base: 'pascal',
    units: [
      u('Pa', 'pascal (Pa)', '1'),
      u('kPa', 'kilopascal (kPa)', '1000'),
      u('bar', 'bar', '100000'),
      u('atm', 'standard atmosphere', '101325'),
      u('psi', 'pound/square inch (psi)', div(LBF, mul(INCH, INCH))),
      u('mmHg', 'millimetre of mercury (= torr)', R('101325', '760')),
    ],
  },
  {
    id: 'energy',
    label: 'Energy',
    base: 'joule',
    units: [
      u('J', 'joule (J)', '1'),
      u('kJ', 'kilojoule (kJ)', '1000'),
      u('cal', 'calorie (thermochemical)', '4.184'),
      u('kcal', 'kilocalorie (thermochemical)', '4184'),
      u('Wh', 'watt-hour', '3600'),
      u('kWh', 'kilowatt-hour', '3600000'),
      u('BTU', 'BTU (International Table)', '1055.05585262'),
    ],
  },
  {
    id: 'temperature',
    label: 'Temperature',
    base: 'kelvin',
    units: [u('C', 'degree Celsius', '1'), u('F', 'degree Fahrenheit', '1'), u('K', 'kelvin', '1')],
  },
]

const ABS_ZERO_K = rat(0n)
const C_OFFSET = D('273.15')
const F_OFFSET = D('459.67')
const FIVE_NINTHS = R('5', '9')

function toKelvin(id: string, v: Rat): Rat {
  if (id === 'K') return v
  if (id === 'C') return add(v, C_OFFSET)
  return mul(add(v, F_OFFSET), FIVE_NINTHS)
}
function fromKelvin(id: string, k: Rat): Rat {
  if (id === 'K') return k
  if (id === 'C') return sub(k, C_OFFSET)
  return sub(div(k, FIVE_NINTHS), F_OFFSET)
}

export interface Conversion {
  text: string
  exact: string
  /** Multiplicative factor as an exact fraction; null for temperature, which is an affine conversion. */
  factor: string | null
}

export function convert(
  category: string,
  from: string,
  to: string,
  input: string,
  digits = 9,
): Conversion {
  const cat = CATEGORIES.find((c) => c.id === category)
  const a = cat?.units.find((x) => x.id === from)
  const b = cat?.units.find((x) => x.id === to)
  if (!cat || !a || !b) throw new DevError('Choose two units from the same category.')
  if (!Number.isInteger(digits) || digits < 0 || digits > 15)
    throw new DevError('Decimals must be from 0 to 15.')
  const v = parseDecimal(input)
  let out: Rat
  let factor: string | null = null
  if (category === 'temperature') {
    const k = toKelvin(from, v)
    if (k.n < ABS_ZERO_K.n) throw new DevError('That is below absolute zero.')
    out = fromKelvin(to, k)
  } else {
    const f = div(a.f, b.f)
    out = mul(v, f)
    factor = fractionText(f)
  }
  return { text: formatRat(out, digits), exact: fractionText(out), factor }
}
