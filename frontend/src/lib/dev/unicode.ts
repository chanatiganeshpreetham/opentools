import { assertTextSize } from './errors'

export interface CodePointInfo {
  /** Code point value; lone surrogates are reported as such. */
  cp: number
  /** The character, or "" for control characters and lone surrogates. */
  char: string
  label: string
  /** General category such as Lu, Nd, Zs, Mn (null for lone surrogates). */
  category: string | null
  utf8: string
  utf16: string
  /** Index of the first UTF-16 unit. */
  index: number
  loneSurrogate: boolean
}

const CATEGORIES = [
  'Lu',
  'Ll',
  'Lt',
  'Lm',
  'Lo',
  'Mn',
  'Mc',
  'Me',
  'Nd',
  'Nl',
  'No',
  'Pc',
  'Pd',
  'Ps',
  'Pe',
  'Pi',
  'Pf',
  'Po',
  'Sm',
  'Sc',
  'Sk',
  'So',
  'Zs',
  'Zl',
  'Zp',
  'Cc',
  'Cf',
  'Cs',
  'Co',
  'Cn',
]
const TESTS = CATEGORIES.map((c) => [c, new RegExp(`^\\p{${c}}$`, 'u')] as const)

export function categoryOf(ch: string): string {
  for (const [c, re] of TESTS) if (re.test(ch)) return c
  return 'Cn'
}

const hex = (n: number, w: number) => n.toString(16).toUpperCase().padStart(w, '0')
const bytes = (a: number[]) => a.map((b) => hex(b, 2)).join(' ')

export function utf8Of(cp: number): number[] {
  if (cp < 0x80) return [cp]
  if (cp < 0x800) return [0xc0 | (cp >> 6), 0x80 | (cp & 63)]
  if (cp < 0x10000) return [0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)]
  return [0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)]
}

export const MAX_INSPECT = 5000

export function inspect(text: string): { items: CodePointInfo[]; truncated: boolean } {
  assertTextSize(text)
  const items: CodePointInfo[] = []
  let index = 0
  let truncated = false
  for (const ch of text) {
    if (items.length >= MAX_INSPECT) {
      truncated = true
      break
    }
    const cp = ch.codePointAt(0) as number
    const lone = cp >= 0xd800 && cp <= 0xdfff
    const units =
      cp > 0xffff
        ? [Math.floor((cp - 0x10000) / 0x400) + 0xd800, ((cp - 0x10000) % 0x400) + 0xdc00]
        : [cp]
    const cat = lone ? null : categoryOf(ch)
    items.push({
      cp,
      char: lone || cat === 'Cc' || cat === 'Cf' || cat === 'Zl' || cat === 'Zp' ? '' : ch,
      label: `U+${hex(cp, 4)}`,
      category: cat,
      // a lone surrogate has no valid UTF-8; the bytes shown are what a lenient encoder would write and are flagged
      utf8: lone ? '(not valid UTF-8)' : bytes(utf8Of(cp)),
      utf16: units.map((u) => hex(u, 4)).join(' '),
      index,
      loneSurrogate: lone,
    })
    index += units.length
  }
  return { items, truncated }
}

export function graphemes(text: string): string[] {
  const Seg = (
    Intl as unknown as {
      Segmenter?: new (
        l: string | undefined,
        o: { granularity: string },
      ) => { segment(s: string): Iterable<{ segment: string }> }
    }
  ).Segmenter
  if (!Seg) return [...text]
  return [...new Seg(undefined, { granularity: 'grapheme' }).segment(text)].map((s) => s.segment)
}

export const FORMS = ['NFC', 'NFD', 'NFKC', 'NFKD'] as const
export type Form = (typeof FORMS)[number]
export const normalizeAll = (text: string): Record<Form, string> => ({
  NFC: text.normalize('NFC'),
  NFD: text.normalize('NFD'),
  NFKC: text.normalize('NFKC'),
  NFKD: text.normalize('NFKD'),
})

/** Escape every code point above ASCII (or all) as \u{...}, &#x...; or percent-encoded UTF-8. */
export function escapes(text: string): { js: string; html: string; utf8: string } {
  let js = ''
  let html = ''
  let utf8 = ''
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number
    if (cp < 128 && cp >= 32) {
      js += ch
      html += ch
      utf8 += encodeURIComponent(ch) === ch ? ch : `%${hex(cp, 2)}`
    } else {
      js += `\\u{${hex(cp, 1)}}`
      html += `&#x${hex(cp, 1)};`
      utf8 +=
        cp >= 0xd800 && cp <= 0xdfff
          ? '%EF%BF%BD'
          : utf8Of(cp)
              .map((b) => `%${hex(b, 2)}`)
              .join('')
    }
  }
  return { js, html, utf8 }
}
