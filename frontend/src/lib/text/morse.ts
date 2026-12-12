import { assertTextSize, DevError } from '../dev/errors'

/**
 * International Morse code per ITU-R M.1677-1: letters, digits and the punctuation the
 * recommendation lists. "(" and ")" share one code in the standard, so decoding yields "(".
 */
export const MORSE: Record<string, string> = {
  A: '.-',
  B: '-...',
  C: '-.-.',
  D: '-..',
  E: '.',
  F: '..-.',
  G: '--.',
  H: '....',
  I: '..',
  J: '.---',
  K: '-.-',
  L: '.-..',
  M: '--',
  N: '-.',
  O: '---',
  P: '.--.',
  Q: '--.-',
  R: '.-.',
  S: '...',
  T: '-',
  U: '..-',
  V: '...-',
  W: '.--',
  X: '-..-',
  Y: '-.--',
  Z: '--..',
  '0': '-----',
  '1': '.----',
  '2': '..---',
  '3': '...--',
  '4': '....-',
  '5': '.....',
  '6': '-....',
  '7': '--...',
  '8': '---..',
  '9': '----.',
  '.': '.-.-.-',
  ',': '--..--',
  ':': '---...',
  '?': '..--..',
  "'": '.----.',
  '-': '-....-',
  '/': '-..-.',
  '(': '-.--.-',
  ')': '-.--.-',
  '"': '.-..-.',
  '@': '.--.-.',
  '=': '-...-',
}

const REVERSE: Record<string, string> = {}
for (const [ch, code] of Object.entries(MORSE)) if (!(code in REVERSE)) REVERSE[code] = ch

export interface MorseEncoded {
  morse: string
  /** Distinct characters that have no code and were left out. */
  unsupported: string[]
}

/** Letters are separated by one space and words by " / ". Text is upper-cased first. */
export function toMorse(text: string): MorseEncoded {
  assertTextSize(text)
  const unsupported = new Set<string>()
  const words = text
    .toUpperCase()
    .split(/\s+/)
    .filter((w) => w !== '')
    .map((w) => {
      const codes: string[] = []
      for (const ch of w) {
        const c = MORSE[ch]
        if (c) codes.push(c)
        else unsupported.add(ch)
      }
      return codes.join(' ')
    })
    .filter((w) => w !== '')
  return { morse: words.join(' / '), unsupported: [...unsupported] }
}

/** Accepts . and - (also the dot and dash look-alikes • · – —), spaces between letters and / or 3+ spaces between words. */
export function fromMorse(input: string): string {
  assertTextSize(input)
  const norm = input
    .replace(/[•·∙]/g, '.')
    .replace(/[–—−_]/g, '-')
    .replace(/\r?\n/g, ' / ')
    .trim()
  if (norm === '') throw new DevError('Enter Morse code made of dots and dashes.')
  const bad = /[^.\-/\s|]/.exec(norm)
  if (bad)
    throw new DevError(
      `"${bad[0]}" cannot appear in Morse code. Use dots (.) and dashes (-), spaces between letters and / between words.`,
    )
  const unknown: string[] = []
  const words = norm.split(/\s*[/|]\s*|\s{3,}/).filter((w) => w.trim() !== '')
  const out = words.map((w) =>
    w
      .trim()
      .split(/\s+/)
      .map((code) => {
        const ch = REVERSE[code]
        if (ch === undefined) unknown.push(code)
        return ch ?? '?'
      })
      .join(''),
  )
  if (unknown.length)
    throw new DevError(
      `These are not Morse codes in the ITU table: ${[...new Set(unknown)].slice(0, 5).join(' ')}. Check the spacing between letters.`,
    )
  return out.join(' ')
}
