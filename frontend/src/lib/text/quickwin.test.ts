// @vitest-environment node
import vm from 'node:vm'
import fx from './quickwin.fixtures.json'
import { DevError } from '../dev/errors'
import { binaryToText, hexToText, textToBinary, textToHex } from './encodings'
import { bruteForce, caesar, rot13 } from './cipher'
import { escapeText, unescapeText } from './escape'
import { lorem, mulberry32 } from './lorem'
import { fromMorse, MORSE, toMorse } from './morse'
import { fromRoman, romanAuto, toRoman } from './roman'
import { slugify } from './slug'
import {
  numberToOrdinalWords,
  numberToWords,
  ordinalSuffix,
  parseWholeNumber,
  WORDS_LIMIT,
} from './words'

const fails = (fn: () => unknown): string => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  throw new Error('expected a DevError')
}

describe('text <-> hex / binary (oracle: Python bytes.hex, format(b, "08b"), binascii)', () => {
  it.each(fx.hexbin.map((c) => [JSON.stringify(c.text), c] as const))('%s', (_, c) => {
    expect(textToHex(c.text)).toBe(c.hex)
    expect(textToHex(c.text, { separator: '' })).toBe(c.b2a)
    expect(textToBinary(c.text)).toBe(c.bin)
    expect(hexToText(c.hex)).toBe(c.text)
    expect(hexToText(c.b2a.toUpperCase())).toBe(c.text)
    expect(binaryToText(c.bin)).toBe(c.text)
  })
  it('formats: upper case, 0x prefix, comma separator, and tolerant parsing', () => {
    expect(textToHex('Hi', { separator: ', ', prefix: true, upper: true })).toBe('0x48, 0x69')
    expect(hexToText('0x48, 0x69')).toBe('Hi')
    expect(hexToText('48:69\n21')).toBe('Hi!')
    expect(binaryToText('01001000,01101001')).toBe('Hi')
  })
  it('explains empty, odd, non-hex, non-binary and non-UTF-8 input', () => {
    expect(fails(() => hexToText(''))).toContain('Enter hex')
    expect(fails(() => hexToText('abc'))).toContain('odd number')
    expect(fails(() => hexToText('4g'))).toContain('"g" is not a hex digit')
    expect(fails(() => hexToText('ff fe'))).toContain('not valid UTF-8')
    expect(fails(() => binaryToText('0100100'))).toContain('multiple of 8')
    expect(fails(() => binaryToText('0102'))).toContain('"2"')
    expect(fails(() => binaryToText('  '))).toContain('Enter binary')
    expect(textToHex('')).toBe('')
  })
})

describe('Caesar and ROT13 (oracle: Python str.maketrans and codecs rot13)', () => {
  it('every shift 0-25 of 7 texts matches', () => {
    expect(fx.caesar.length).toBe(7 * 26)
    for (const [text, k, out] of fx.caesar as [string, number, string][])
      expect(caesar(text, k), `${text} ${k}`).toBe(out)
  })
  it('rot13 matches codecs and is its own inverse', () => {
    for (const [text, out] of fx.rot13 as [string, string][]) {
      expect(rot13(text)).toBe(out)
      expect(rot13(rot13(text))).toBe(text)
    }
  })
  it('negative and large shifts wrap; non-integers are refused; brute force lists 25', () => {
    expect(caesar('abc', -1)).toBe('zab')
    expect(caesar('abc', 27)).toBe('bcd')
    expect(caesar('Hello', 0)).toBe('Hello')
    expect(fails(() => caesar('a', 1.5))).toContain('whole number')
    const all = bruteForce('Khoor')
    expect(all).toHaveLength(25)
    expect(all[22]).toEqual({ shift: 23, text: 'Hello' })
  })
})

describe('Roman numerals (oracle: independent Python digit-by-digit builder)', () => {
  it('toRoman matches for every number 1..3999', () => {
    const bad: number[] = []
    fx.roman.forEach((r, i) => {
      if (toRoman(i + 1) !== r) bad.push(i + 1)
    })
    expect(bad).toEqual([])
    expect(fx.roman).toHaveLength(3999)
  })
  it('fromRoman reads every canonical numeral back', () => {
    const bad: string[] = []
    fx.roman.forEach((r, i) => {
      if (fromRoman(r) !== i + 1) bad.push(r)
    })
    expect(bad).toEqual([])
  })
  it('rejects every non-canonical or out-of-range form', () => {
    for (const s of fx.romanInvalid) expect(() => fromRoman(s), JSON.stringify(s)).toThrow(DevError)
  })
  it('limits, case, auto detection', () => {
    expect(() => toRoman(0)).toThrow(DevError)
    expect(() => toRoman(4000)).toThrow(DevError)
    expect(() => toRoman(1.5)).toThrow(DevError)
    expect(fromRoman(' mcmxciv ')).toBe(1994)
    expect(romanAuto('2024')).toEqual({ kind: 'to-roman', value: 'MMXXIV' })
    expect(romanAuto('xiv')).toEqual({ kind: 'to-number', value: '14' })
    expect(fails(() => romanAuto('-5'))).toContain('1 to 3999')
    expect(fails(() => romanAuto('0'))).toContain('1 to 3999')
    expect(fails(() => romanAuto('IIII'))).toContain('standard Roman numeral')
    expect(fails(() => romanAuto('XIZ'))).toContain('"Z"')
  })
})

describe('number to words (oracle: independent Python implementation, then hand tables)', () => {
  it('cardinal US/UK and ordinal US/UK match for the whole fixture table', () => {
    expect(fx.words.length).toBeGreaterThan(250)
    for (const c of fx.words) {
      const n = BigInt(c.n)
      expect(numberToWords(n), c.n).toBe(c.us)
      expect(numberToWords(n, 'british'), `${c.n} uk`).toBe(c.uk)
      expect(numberToOrdinalWords(n), `${c.n} ord`).toBe(c.ord)
      expect(numberToOrdinalWords(n, 'british'), `${c.n} ord uk`).toBe(c.ordUk)
    }
  })
  it('hand-verified examples', () => {
    expect(numberToWords(0n)).toBe('zero')
    expect(numberToWords(21n)).toBe('twenty-one')
    expect(numberToWords(100n)).toBe('one hundred')
    expect(numberToWords(1234n)).toBe('one thousand two hundred thirty-four')
    expect(numberToWords(1234n, 'british')).toBe('one thousand two hundred and thirty-four')
    expect(numberToWords(1000005n, 'british')).toBe('one million and five')
    expect(numberToWords(-7n)).toBe('minus seven')
    expect(numberToWords(WORDS_LIMIT)).toMatch(
      /^nine hundred ninety-nine sextillion .* nine hundred ninety-nine$/,
    )
    expect(numberToOrdinalWords(1n)).toBe('first')
    expect(numberToOrdinalWords(12n)).toBe('twelfth')
    expect(numberToOrdinalWords(20n)).toBe('twentieth')
    expect(numberToOrdinalWords(21n)).toBe('twenty-first')
    expect(numberToOrdinalWords(100n)).toBe('one hundredth')
    expect(numberToOrdinalWords(0n)).toBe('zeroth')
    expect(ordinalSuffix(1n)).toBe('1st')
    expect(ordinalSuffix(11n)).toBe('11th')
    expect(ordinalSuffix(112n)).toBe('112th')
    expect(ordinalSuffix(23n)).toBe('23rd')
    expect(ordinalSuffix(-2n)).toBe('-2nd')
  })
  it('parsing: grouping, signs, decimals, junk, limit', () => {
    expect(parseWholeNumber('1,234,567')).toBe(1234567n)
    expect(parseWholeNumber(' -42 ')).toBe(-42n)
    expect(parseWholeNumber('007')).toBe(7n)
    expect(fails(() => parseWholeNumber(''))).toContain('Enter a whole number')
    expect(fails(() => parseWholeNumber('3.5'))).toContain('whole numbers')
    expect(fails(() => parseWholeNumber('12a'))).toContain('not a whole number')
    expect(fails(() => parseWholeNumber('1' + '0'.repeat(24)))).toContain('too large')
    expect(fails(() => parseWholeNumber('-' + '9'.repeat(25)))).toContain('too large')
  })
})

describe('Morse code (ITU-R M.1677-1; table re-typed independently in the Python generator)', () => {
  it('the table equals the independently typed one', () => {
    expect(MORSE).toEqual(fx.morseTable)
  })
  it('encodes the example sentences identically', () => {
    for (const c of fx.morse) expect(toMorse(c.in).morse, c.in).toBe(c.out)
  })
  it('SOS and round trip (letters and digits survive; case is lost)', () => {
    expect(toMorse('SOS').morse).toBe('... --- ...')
    const t = 'HELLO WORLD 2024. OK?'
    expect(fromMorse(toMorse(t).morse)).toBe(t)
    expect(fromMorse('... --- ... / ... --- ...')).toBe('SOS SOS')
    expect(fromMorse('•••   −−−   •••')).toBe('S O S') // three spaces = word gap
    expect(fromMorse('.... .. \n .... .. ')).toBe('HI HI')
  })
  it('reports unsupported characters instead of guessing', () => {
    const r = toMorse('héllo #1 {x}')
    expect(r.unsupported.sort()).toEqual(['#', 'É', '{', '}'].sort())
    expect(r.morse).toBe('.... .-.. .-.. --- / .---- / -..-')
    expect(toMorse('').morse).toBe('')
    expect(toMorse('日本').morse).toBe('')
  })
  it('"(" and ")" share a code, so decoding gives "("', () => {
    expect(toMorse('(a)').morse).toBe('-.--.- .- -.--.-')
    expect(fromMorse('-.--.- .- -.--.-')).toBe('(A(')
  })
  it('explains bad input', () => {
    expect(fails(() => fromMorse(''))).toContain('Enter Morse')
    expect(fails(() => fromMorse('... abc'))).toContain('"a"')
    expect(fails(() => fromMorse('.......... .-'))).toContain('not Morse codes')
  })
})

describe('slug (oracle: Python unicodedata NFKD + re, same documented rules)', () => {
  it('ASCII mode with three separators matches for 18 inputs', () => {
    for (const c of fx.slugs) {
      const sep = c.sep as '-' | '_' | ''
      let got: string
      try {
        got = slugify(c.in, { separator: sep, charset: 'ascii', maxLength: 0 })
      } catch (e) {
        if (!(e instanceof DevError)) throw e
        got = ''
      }
      expect(got, JSON.stringify([c.in, c.sep])).toBe(c.ascii)
    }
  })
  it('unicode mode keeps letters of every script', () => {
    for (const c of fx.slugsUnicode)
      expect(slugify(c.in, { separator: '-', charset: 'unicode', maxLength: 0 }), c.in).toBe(c.out)
  })
  it('hand examples, max length, errors', () => {
    const o = { separator: '-' as const, charset: 'ascii' as const, maxLength: 0 }
    expect(slugify('Hello, World!', o)).toBe('hello-world')
    expect(slugify("Don't stop", o)).toBe('dont-stop')
    expect(slugify('Crème Brûlée', o)).toBe('creme-brulee')
    expect(slugify('Tom & Jerry', o)).toBe('tom-and-jerry')
    expect(slugify('the quick brown fox', { ...o, maxLength: 12 })).toBe('the-quick')
    expect(slugify('the quick brown fox', { ...o, maxLength: 9 })).toBe('the-quick')
    expect(slugify('abcdefghij', { ...o, maxLength: 4 })).toBe('abcd')
    expect(fails(() => slugify('日本語', o))).toContain('Keep letters of any script')
    expect(fails(() => slugify('   ', o))).toContain('Nothing is left')
    expect(fails(() => slugify('!!!', { ...o, charset: 'unicode' }))).toContain('no letters')
  })
})

describe('string escaping', () => {
  it('JSON matches Python json.dumps, with and without ensure_ascii, and unescapes back', () => {
    for (const c of fx.json) {
      expect(escapeText('json', c.in), c.in).toBe(c.out)
      expect(escapeText('json', c.in, { ascii: true }), c.in).toBe(c.ascii)
      expect(unescapeText('json', c.out)).toBe(c.in)
      expect(unescapeText('json', c.ascii)).toBe(c.in)
    }
  })
  it('JSON unescape refuses bad escapes, raw quotes and raw line breaks', () => {
    expect(fails(() => unescapeText('json', 'a"b'))).toContain('not the inside of a valid JSON')
    expect(fails(() => unescapeText('json', '\\x41'))).toContain('JSON string')
    expect(fails(() => unescapeText('json', 'a\nb'))).toContain('JSON string')
    expect(fails(() => unescapeText('json', 'trailing\\'))).toContain('JSON string')
  })
  it('CSV matches Python csv.writer for three delimiters and reads back', () => {
    expect(fx.csv.length).toBeGreaterThan(30)
    for (const c of fx.csv) {
      const d = c.delim as ',' | ';' | '\t'
      expect(escapeText('csv', c.in, { delimiter: d }), JSON.stringify(c)).toBe(c.out)
      expect(unescapeText('csv', c.out)).toBe(c.in)
    }
  })
  it('CSV edge cases', () => {
    expect(escapeText('csv', '')).toBe('')
    expect(unescapeText('csv', '"a""b"')).toBe('a"b')
    expect(unescapeText('csv', 'plain')).toBe('plain')
    expect(fails(() => unescapeText('csv', '"open'))).toContain('closing quote')
    expect(fails(() => unescapeText('csv', '"a"b"'))).toContain('doubled')
  })
  it('SQL literal matches what SQLite itself reads back (fixtures built via sqlite3)', () => {
    for (const c of fx.sql) {
      expect(escapeText('sql', c.in), c.in).toBe(c.out)
      expect(unescapeText('sql', c.out)).toBe(c.in)
    }
    expect(fails(() => escapeText('sql', 'a\0b'))).toContain('NUL')
    expect(fails(() => unescapeText('sql', "'a'b'"))).toContain('doubled')
    expect(fails(() => unescapeText('sql', 'abc'))).toContain('single quote')
  })
  it('JavaScript: the engine itself (node vm) reads the escaped text back for tricky strings and 300 random ones', () => {
    const rnd = mulberry32(99)
    const pool = [
      'a',
      "'",
      '"',
      '`',
      '\\',
      '\n',
      '\r',
      '\t',
      '\0',
      '1',
      '$',
      '{',
      ' ',
      ' ',
      '\u007f',
      '\u0001',
      'é',
      '日',
      '😀',
      '\ud800',
    ]
    const strings = ['', 'plain', "it's", 'a${b}', '\0' + '7', 'tab\tnew\nline']
    for (let i = 0; i < 300; i++) {
      let s = ''
      const n = 1 + Math.floor(rnd() * 12)
      for (let k = 0; k < n; k++) s += pool[Math.floor(rnd() * pool.length)]
      strings.push(s)
    }
    for (const s of strings)
      for (const quote of ["'", '"', '`'] as const)
        for (const ascii of [false, true]) {
          const esc = escapeText('js', s, { quote, ascii })
          const back = vm.runInNewContext(`${quote}${esc}${quote}`) as string
          expect(back, JSON.stringify([s, quote, ascii])).toBe(s)
          if (ascii) expect(/^[\x00-\x7f]*$/.test(esc)).toBe(true) // eslint-disable-line no-control-regex
        }
  })
  it('JavaScript unescape agrees with the engine on valid literals and rejects octal/short escapes', () => {
    for (const lit of [
      'a\\nb',
      '\\x41\\u0042\\u{1F600}',
      '\\0',
      '\\\\',
      "\\'",
      '\\q',
      'x\\\ny',
      '\\u00e9',
    ]) {
      const expected = vm.runInNewContext(`'${lit}'`) as string
      expect(unescapeText('js', lit), lit).toBe(expected)
    }
    expect(fails(() => unescapeText('js', '\\1'))).toContain('Octal')
    expect(fails(() => unescapeText('js', '\\x4'))).toContain('two hex')
    expect(fails(() => unescapeText('js', '\\u12'))).toContain('four hex')
    expect(fails(() => unescapeText('js', '\\u{110000}'))).toContain('code point')
    expect(fails(() => unescapeText('js', 'end\\'))).toContain('lone backslash')
  })
})

describe('lorem ipsum', () => {
  it('mulberry32 matches an independent Python 32-bit implementation exactly', () => {
    for (const r of fx.rng) {
      const g = mulberry32(r.seed)
      expect(r.values.map(() => g())).toEqual(r.values)
    }
  })
  const base = { unit: 'paragraphs', count: 3, seed: 7, classicStart: true } as const
  it('is deterministic per seed and differs between seeds', () => {
    expect(lorem(base)).toBe(lorem(base))
    expect(lorem({ ...base, seed: 8 })).not.toBe(lorem(base))
  })
  it('honours units and counts', () => {
    expect(lorem(base).split('\n\n')).toHaveLength(3)
    expect(lorem(base).startsWith('Lorem ipsum dolor sit amet, consectetur adipiscing elit')).toBe(
      true,
    )
    const w = lorem({ unit: 'words', count: 25, seed: 1, classicStart: false })
    expect(w.split(' ')).toHaveLength(25)
    expect(lorem({ unit: 'words', count: 3, seed: 1, classicStart: true })).toBe(
      'lorem ipsum dolor',
    )
    const s = lorem({ unit: 'sentences', count: 6, seed: 2, classicStart: false })
    expect(s.match(/\./g)).toHaveLength(6)
    expect(/^[A-Z]/.test(s)).toBe(true)
    const n = lorem({ unit: 'words', count: 20000, seed: 3, classicStart: false }).split(' ').length
    expect(n).toBe(20000)
  })
  it('refuses zero, too many, non-integers and bad seeds', () => {
    expect(() => lorem({ ...base, count: 0 })).toThrow(DevError)
    expect(() => lorem({ ...base, count: 201 })).toThrow(DevError)
    expect(() => lorem({ ...base, count: 1.5 })).toThrow(DevError)
    expect(() => lorem({ ...base, seed: -1 })).toThrow(DevError)
    expect(() => lorem({ ...base, seed: 2 ** 32 })).toThrow(DevError)
  })
})
