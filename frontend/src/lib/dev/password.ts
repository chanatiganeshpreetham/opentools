import { DevError } from './errors'

export const CLASSES = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.<>?/~',
} as const
export type ClassName = keyof typeof CLASSES
export const AMBIGUOUS = 'Il1O0o|`\'"'
export const MAX_LENGTH = 256

export type RandomBytes = (n: number) => Uint8Array
export const cryptoBytes: RandomBytes = (n) => {
  const c = globalThis.crypto
  if (!c?.getRandomValues) throw new DevError('This browser has no secure random number generator.')
  const out = new Uint8Array(n)
  for (let i = 0; i < n; i += 65536) c.getRandomValues(out.subarray(i, Math.min(n, i + 65536)))
  return out
}

/** Uniform integer in [0, n) by rejection sampling over whole 32-bit words (no modulo bias). */
export function randomInt(n: number, bytes: RandomBytes): number {
  if (!Number.isInteger(n) || n < 1 || n > 2 ** 32) throw new RangeError('n out of range')
  if (n === 1) return 0
  const limit = 2 ** 32 - (2 ** 32 % n) // largest multiple of n that fits in 2^32
  for (;;) {
    const b = bytes(4)
    const x =
      ((b[0] as number) * 2 ** 24 +
        (b[1] as number) * 2 ** 16 +
        (b[2] as number) * 2 ** 8 +
        (b[3] as number)) >>>
      0
    if (x < limit) return x % n
  }
}

export interface PasswordOptions {
  length: number
  classes: ClassName[]
  excludeAmbiguous: boolean
}

export function alphabets(o: PasswordOptions): string[] {
  if (o.classes.length === 0) throw new DevError('Choose at least one kind of character.')
  return o.classes.map((c) =>
    o.excludeAmbiguous
      ? [...CLASSES[c]].filter((ch) => !AMBIGUOUS.includes(ch)).join('')
      : CLASSES[c],
  )
}

/** Generates a password with at least one character from every chosen class. */
export function generatePassword(o: PasswordOptions, bytes: RandomBytes = cryptoBytes): string {
  if (!Number.isInteger(o.length) || o.length < 1 || o.length > MAX_LENGTH)
    throw new DevError(`The length must be a whole number from 1 to ${MAX_LENGTH}.`)
  const sets = alphabets(o)
  if (o.length < sets.length)
    throw new DevError(
      `A length of ${o.length} is too short to include every chosen kind of character.`,
    )
  const all = [...new Set(sets.join(''))]
  const chars: string[] = sets.map((s) => s[randomInt(s.length, bytes)] as string)
  while (chars.length < o.length) chars.push(all[randomInt(all.length, bytes)] as string)
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1, bytes) // Fisher-Yates
    ;[chars[i], chars[j]] = [chars[j] as string, chars[i] as string]
  }
  return chars.join('')
}

/** Upper bound of the strength in bits, assuming every position is drawn from the full combined alphabet. */
export function entropyBits(o: PasswordOptions): number {
  const size = new Set(alphabets(o).join('')).size
  return o.length * Math.log2(size)
}
