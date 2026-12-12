import { DevError } from '../dev/errors'

const TABLE: [number, string][] = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
]

export const ROMAN_MAX = 3999

export function toRoman(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > ROMAN_MAX)
    throw new DevError(`Roman numerals here cover whole numbers from 1 to ${ROMAN_MAX}.`)
  let out = ''
  for (const [v, s] of TABLE)
    while (n >= v) {
      out += s
      n -= v
    }
  return out
}

const STRICT = /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/

/** Strict parse: only the standard subtractive form (IV, not IIII; no VX, IC, etc.). Case is ignored. */
export function fromRoman(text: string): number {
  const s = text.trim().toUpperCase()
  if (s === '') throw new DevError('Enter a Roman numeral such as MCMXCIV.')
  const bad = /[^IVXLCDM]/.exec(s)
  if (bad) throw new DevError(`"${bad[0]}" is not a Roman numeral letter (I V X L C D M).`)
  if (!STRICT.test(s))
    throw new DevError(
      `"${s}" is not a standard Roman numeral. Use the usual form, for example IV for 4 (not IIII) and XC for 90 (not LXXXX); at most three of the same letter in a row.`,
    )
  let n = 0
  let rest = s
  for (const [v, sym] of TABLE)
    while (rest.startsWith(sym)) {
      n += v
      rest = rest.slice(sym.length)
    }
  return n
}

/** Converts whichever the user typed: digits to Roman, or Roman to digits. */
export function romanAuto(text: string): { kind: 'to-roman' | 'to-number'; value: string } {
  const t = text.trim()
  if (/^\d+$/.test(t)) {
    if (t.length > 6) throw new DevError(`Roman numerals here cover 1 to ${ROMAN_MAX}.`)
    return { kind: 'to-roman', value: toRoman(Number(t)) }
  }
  if (/^[+-]\d+$/.test(t) || /^\d*\.\d+$/.test(t))
    throw new DevError(`Roman numerals here cover whole numbers from 1 to ${ROMAN_MAX}.`)
  return { kind: 'to-number', value: String(fromRoman(t)) }
}
