// @vitest-environment node
import hmacCases from './hmac.fixtures.json'
import baseCases from './base.fixtures.json'
import { DevError } from './errors'
import { hmac, keyBytes, toBase64, toHex, type HmacAlgorithm, type KeyFormat } from './hmac'
import { formatInteger, parseInteger, widthView, MAX_DIGITS } from './base'
import {
  generatePassword,
  entropyBits,
  randomInt,
  AMBIGUOUS,
  CLASSES,
  type RandomBytes,
} from './password'

const err = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  return ''
}

describe('HMAC against Python hmac (32 cases incl. RFC 4231 case 1, 2, large key)', () => {
  it.each(hmacCases.map((c, i) => [i, c] as const))('case %i', async (_i, c) => {
    const key = keyBytes(c.key, c.keyFormat as KeyFormat)
    const mac = await hmac(c.alg as HmacAlgorithm, key, new TextEncoder().encode(c.data))
    expect(toHex(mac)).toBe(c.hex)
    expect(toBase64(mac)).toBe(c.base64)
  })
  it('RFC 4231 test case 1 for SHA-256 is the published value', async () => {
    const mac = await hmac(
      'SHA-256',
      keyBytes('0b'.repeat(20), 'hex'),
      new TextEncoder().encode('Hi There'),
    )
    expect(toHex(mac)).toBe('b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7')
  })
  it('rejects malformed keys with messages', () => {
    expect(err(() => keyBytes('abc', 'hex'))).toContain('odd number')
    expect(err(() => keyBytes('zz', 'hex'))).toContain('not valid hex')
    expect(err(() => keyBytes('@@@@', 'base64'))).toContain('Base64')
    expect(err(() => keyBytes('QUJD=x', 'base64'))).toContain('Base64')
    expect(Array.from(keyBytes('0x0A ff', 'hex'))).toEqual([10, 255])
    expect(Array.from(keyBytes('-_-_', 'base64'))).toEqual([251, 255, 191]) // base64url accepted
  })
})

describe('number base against Python int()/own formatter (518 cases)', () => {
  it("parse and format agree for every fixture, and two's complement views match", () => {
    for (const c of baseCases) {
      const n = BigInt(c.n)
      expect(parseInteger(c.text, c.base)).toBe(n)
      expect(formatInteger(n, c.base)).toBe(c.text)
      for (const bits of [8, 16, 32, 64] as const)
        expect(widthView(n, bits)).toEqual({ bits, ...c.views[String(bits) as '8'] })
    }
  })
  it('known values: 2^64-1, negatives, prefixes, separators, case', () => {
    expect(parseInteger('0xFFFF_FFFF_FFFF_FFFF', 16)).toBe(2n ** 64n - 1n)
    expect(parseInteger('-0b1010', 2)).toBe(-10n)
    expect(parseInteger('0b11', 16)).toBe(0xb11n) // a prefix only counts when it matches the base
    expect(parseInteger('  Z ', 36)).toBe(35n)
    expect(parseInteger('007', 8)).toBe(7n)
    expect(widthView(-1n, 8).binary).toBe('11111111')
    expect(widthView(255n, 8)).toMatchObject({ signed: false, unsigned: true, hex: 'FF' })
    expect(widthView(256n, 8).binary).toBeNull()
  })
  it('rejects bad digits, empty input, bad base and huge input', () => {
    expect(err(() => parseInteger('12', 2))).toContain('"2" is not a valid digit in base 2')
    expect(err(() => parseInteger('', 10))).toContain('Enter a number')
    expect(err(() => parseInteger('-', 10))).toContain('Enter a number')
    expect(err(() => parseInteger('1', 1))).toContain('from 2 to 36')
    expect(err(() => parseInteger('1', 37))).toContain('from 2 to 36')
    expect(err(() => parseInteger('1.5', 10))).toContain('not a valid digit')
    expect(err(() => parseInteger('1'.repeat(MAX_DIGITS + 1), 10))).toContain('not supported')
    expect(parseInteger('9'.repeat(MAX_DIGITS), 10) > 0n).toBe(true)
  })
})

describe('password generator', () => {
  const fixed = (seq: number[]): RandomBytes => {
    let i = 0
    return (n) => Uint8Array.from({ length: n }, () => seq[i++ % seq.length] as number)
  }
  it('randomInt rejects values in the biased tail (n = 3: 2^32 mod 3 = 1, so 0xFFFFFFFF is skipped)', () => {
    // First word 0xFFFFFFFF is >= limit and must be rejected; the second word 0x00000004 gives 4 % 3 = 1.
    expect(randomInt(3, fixed([255, 255, 255, 255, 0, 0, 0, 4]))).toBe(1)
    expect(randomInt(1, fixed([1]))).toBe(0)
    expect(() => randomInt(0, fixed([1]))).toThrow(RangeError)
  })
  it('randomInt is uniform: chi-square over 120,000 draws for n = 7 with a seeded generator', () => {
    let s = 123456789
    const lcg: RandomBytes = (n) =>
      Uint8Array.from(
        { length: n },
        () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0), s >>> 24),
      )
    const counts = new Array(7).fill(0) as number[]
    for (let i = 0; i < 120000; i++) counts[randomInt(7, lcg)]!++
    const exp = 120000 / 7
    const chi = counts.reduce((a, c) => a + (c - exp) ** 2 / exp, 0)
    expect(chi).toBeLessThan(22.5) // 6 degrees of freedom, p = 0.001
  })
  it('length, class coverage, ambiguous exclusion and entropy (500 passwords)', () => {
    for (let t = 0; t < 500; t++) {
      const o = {
        length: 4 + (t % 30),
        classes: ['lower', 'upper', 'digits', 'symbols'] as const,
        excludeAmbiguous: t % 2 === 0,
      }
      const p = generatePassword({ ...o, classes: [...o.classes] })
      expect(p).toHaveLength(o.length)
      for (const c of o.classes) expect([...p].some((ch) => CLASSES[c].includes(ch))).toBe(true)
      if (o.excludeAmbiguous) expect([...p].some((ch) => AMBIGUOUS.includes(ch))).toBe(false)
    }
    expect(entropyBits({ length: 10, classes: ['digits'], excludeAmbiguous: false })).toBeCloseTo(
      33.2,
      1,
    )
  })
  it('errors: no classes, too short, bad length', () => {
    expect(
      err(() => generatePassword({ length: 8, classes: [], excludeAmbiguous: false })),
    ).toContain('at least one')
    expect(
      err(() =>
        generatePassword({ length: 1, classes: ['lower', 'upper'], excludeAmbiguous: false }),
      ),
    ).toContain('too short')
    expect(
      err(() => generatePassword({ length: 0, classes: ['lower'], excludeAmbiguous: false })),
    ).toContain('from 1 to 256')
    expect(
      err(() => generatePassword({ length: 257, classes: ['lower'], excludeAmbiguous: false })),
    ).toContain('from 1 to 256')
  })
  it('two real passwords differ (crypto source works)', () => {
    const o = {
      length: 24,
      classes: ['lower' as const, 'digits' as const],
      excludeAmbiguous: false,
    }
    expect(generatePassword(o)).not.toBe(generatePassword(o))
  })
})
