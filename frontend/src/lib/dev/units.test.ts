// @vitest-environment node
import fixtures from './units.fixtures.json'
import { CATEGORIES, convert, formatRat, parseDecimal, rat, type Rat } from './units'
import { DevError } from './errors'

const err = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  return ''
}

describe('against the Python Fraction oracle (units derived from their defining relations)', () => {
  it(`all ${fixtures.length} cases give the identical decimal text`, () => {
    const bad = fixtures.filter((c) => convert(c.cat, c.from, c.to, c.in, c.digits).text !== c.out)
    expect(bad.slice(0, 5)).toEqual([])
  })
})

describe('reference values', () => {
  const t = (cat: string, a: string, b: string, v: string, want: string, digits = 9) =>
    expect(convert(cat, a, b, v, digits).text).toBe(want)
  it('exact definitions', () => {
    t('length', 'in', 'mm', '1', '25.4')
    t('length', 'mi', 'km', '1', '1.609344')
    t('data', 'GiB', 'B', '1', '1073741824')
    t('data', 'kB', 'B', '1', '1000')
    t('data', 'B', 'bit', '1', '8')
    t('mass', 'lb', 'kg', '1', '0.45359237')
    t('mass', 'oz', 'g', '1', '28.349523125')
    t('area', 'ac', 'm2', '1', '4046.8564224')
    t('volume', 'gal', 'l', '1', '3.785411784')
    t('time', 'wk', 'h', '1', '168')
    t('pressure', 'atm', 'Pa', '1', '101325')
    t('energy', 'kWh', 'J', '1', '3600000')
    t('speed', 'mph', 'kmh', '60', '96.56064')
  })
  it('temperature is affine, not multiplicative', () => {
    t('temperature', 'C', 'F', '0', '32')
    t('temperature', 'C', 'K', '0', '273.15')
    t('temperature', 'F', 'C', '-40', '-40')
    t('temperature', 'C', 'F', '100', '212')
    t('temperature', 'K', 'C', '0', '-273.15')
    expect(convert('temperature', 'C', 'F', '37', 1).text).toBe('98.6')
    expect(err(() => convert('temperature', 'C', 'K', '-300', 3))).toContain('absolute zero')
  })
  it('no floating-point artefacts and exact fractions are available', () => {
    t('length', 'cm', 'm', '0.3', '0.003')
    t('length', 'm', 'cm', '0.1', '10')
    expect(convert('time', 'min', 'h', '1', 15).text).toBe('0.016666666666667')
    expect(convert('time', 'min', 'h', '1').exact).toBe('1/60')
    expect(convert('length', 'in', 'cm', '1').factor).toBe('127/50')
  })
  it('round trip a -> b -> a is exact for exact conversions', () => {
    for (const c of CATEGORIES.filter((x) => x.id !== 'temperature'))
      for (const a of c.units)
        for (const b of c.units) {
          const there = convert(c.id, a.id, b.id, '7.25', 15)
          const back = convert(c.id, b.id, a.id, there.exact.includes('/') ? '0' : there.exact, 15)
          if (!there.exact.includes('/')) expect(back.text).toBe('7.25')
        }
  })
})

describe('input handling', () => {
  it('parses decimals, exponents and separators; rejects junk', () => {
    expect(parseDecimal('1,234.5')).toEqual(rat(12345n, 10n))
    expect(parseDecimal('.5')).toEqual(rat(1n, 2n))
    expect(parseDecimal('1e-3')).toEqual(rat(1n, 1000n))
    expect(parseDecimal('-0')).toEqual(rat(0n))
    for (const bad of ['', ' ', 'abc', 'e5', '--1', '1e', '0x10', 'NaN', 'Infinity'])
      expect(err(() => parseDecimal(bad))).toContain('Enter a number')
    expect(err(() => parseDecimal('1.2.3'))).toContain('Could not read this number')
    expect(err(() => parseDecimal('1e999'))).toContain('exponent')
    expect(err(() => parseDecimal('9'.repeat(500)))).toContain('too many digits')
  })
  it('rounds half away from zero and never prints -0', () => {
    expect(formatRat(rat(5n, 2n), 0)).toBe('3')
    expect(formatRat(rat(-5n, 2n), 0)).toBe('-3')
    expect(formatRat(rat(-1n, 1000n), 2)).toBe('0')
    expect(formatRat(rat(1n, 3n), 3)).toBe('0.333')
  })
  it('rejects unknown units, cross-category units and bad precision', () => {
    expect(err(() => convert('length', 'm', 'kg', '1'))).toContain('same category')
    expect(err(() => convert('nope', 'm', 'm', '1'))).toContain('same category')
    expect(err(() => convert('length', 'm', 'km', '1', 16))).toContain('0 to 15')
    expect(convert('length', 'm', 'km', '1e300', 2).text.length).toBeGreaterThan(290)
  })
})

describe('decimal comma and thousands separators (never guess)', () => {
  const ok: Array<[string, Rat]> = [
    ['1,5', rat(3n, 2n)],
    ['1.5', rat(3n, 2n)],
    ['-1,5', rat(-3n, 2n)],
    ['+1,5', rat(3n, 2n)],
    [',5', rat(1n, 2n)],
    ['0,125', rat(1n, 8n)],
    ['12,34567', rat(1234567n, 100000n)],
    ['1,234.56', rat(123456n, 100n)],
    ['1.234,56', rat(123456n, 100n)],
    ['1,234,567', rat(1234567n)],
    ['1.234.567', rat(1234567n)],
    ['1,234,567.5', rat(12345675n, 10n)],
    ['1.234.567,5', rat(12345675n, 10n)],
    ['1 234,5', rat(12345n, 10n)],
    ['1 234 567', rat(1234567n)],
    ['1\u00a0234.5', rat(12345n, 10n)],
    ['1.234', rat(1234n, 1000n)],
    ['1e3', rat(1000n)],
    ['1,5e3', rat(1500n)],
    ['  2,5  ', rat(5n, 2n)],
    ['1_000', rat(1000n)],
  ]
  for (const [text, want] of ok)
    it(`reads ${JSON.stringify(text)}`, () => expect(parseDecimal(text)).toEqual(want))

  const rejected = [
    '1,2,3',
    '1,23,456',
    '1,234.5,6',
    '1.234.56,7',
    '12,34,567',
    '1 2 3',
    '1,5,',
    '1.,5',
    '1,234,56',
    '1, 5',
    '1 234 5',
  ]
  for (const text of rejected)
    it(`rejects ${JSON.stringify(text)} instead of guessing`, () =>
      expect(err(() => parseDecimal(text))).toMatch(/Could not read this number|Enter a number/))
  it('rejects the ambiguous "1,234" with an explanation of both readings', () => {
    const m = err(() => parseDecimal('1,234'))
    expect(m).toContain('1.234')
    expect(m).toContain('1234')
  })
  it('Celsius to Fahrenheit: 1,5 C is 34.7 F, not 59 F (independent oracle 1.5 * 9 / 5 + 32)', () => {
    expect(convert('temperature', 'C', 'F', '1,5', 6).text).toBe(String(1.5 * 1.8 + 32))
    expect(convert('temperature', 'C', 'F', '1,5', 6).text).toBe(
      convert('temperature', 'C', 'F', '1.5', 6).text,
    )
    expect(err(() => convert('temperature', 'C', 'F', '1,234', 6))).toContain('could mean')
  })
})
