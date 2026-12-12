import { DevError } from './errors'

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz'
const PREFIX: Record<string, number> = { '0x': 16, '0b': 2, '0o': 8 }
export const MAX_DIGITS = 2000

/** Parses an integer written in `base` (2-36). Accepts a leading sign, `_` or spaces between digits, and a matching 0x/0b/0o prefix. */
export function parseInteger(input: string, base: number): bigint {
  if (!Number.isInteger(base) || base < 2 || base > 36)
    throw new DevError('The base must be a whole number from 2 to 36.')
  let s = input.trim().toLowerCase()
  let neg = false
  if (s.startsWith('-') || s.startsWith('+')) {
    neg = s[0] === '-'
    s = s.slice(1).trim()
  }
  const p = PREFIX[s.slice(0, 2)]
  if (p !== undefined && p === base && s.length > 2) s = s.slice(2)
  s = s.replace(/[_\s]/g, '')
  if (s === '') throw new DevError('Enter a number.')
  if (s.length > MAX_DIGITS)
    throw new DevError(`Numbers longer than ${MAX_DIGITS} digits are not supported.`)
  let n = 0n
  const b = BigInt(base)
  for (const ch of s) {
    const d = DIGITS.indexOf(ch)
    if (d < 0 || d >= base) throw new DevError(`"${ch}" is not a valid digit in base ${base}.`)
    n = n * b + BigInt(d)
  }
  return neg ? -n : n
}

export function formatInteger(n: bigint, base: number): string {
  if (base < 2 || base > 36) throw new DevError('The base must be a whole number from 2 to 36.')
  return n.toString(base)
}

export const WIDTHS = [8, 16, 32, 64] as const
export interface WidthView {
  bits: number
  /** Value fits as an unsigned integer of this width. */
  unsigned: boolean
  /** Value fits as a signed (two's complement) integer of this width. */
  signed: boolean
  /** Two's complement bit pattern (always `bits` characters) when the value fits either way, else null. */
  binary: string | null
  hex: string | null
}

export function widthView(n: bigint, bits: number): WidthView {
  const B = BigInt(bits)
  const unsigned = n >= 0n && n < 1n << B
  const signed = n >= -(1n << (B - 1n)) && n < 1n << (B - 1n)
  if (!unsigned && !signed) return { bits, unsigned, signed, binary: null, hex: null }
  const pattern = BigInt.asUintN(bits, n)
  return {
    bits,
    unsigned,
    signed,
    binary: pattern.toString(2).padStart(bits, '0'),
    hex: pattern
      .toString(16)
      .toUpperCase()
      .padStart(bits / 4, '0'),
  }
}
