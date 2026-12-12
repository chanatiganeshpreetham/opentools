import { assertTextSize, DevError } from '../dev/errors'

export interface SlugOptions {
  separator: '-' | '_' | ''
  /** 'ascii' turns letters into a-z0-9 only; 'unicode' keeps letters and numbers of any script. */
  charset: 'ascii' | 'unicode'
  /** Longest slug in characters; 0 = no limit. */
  maxLength: number
}

export const DEFAULT_SLUG: SlugOptions = { separator: '-', charset: 'ascii', maxLength: 0 }

/** Letters that do not decompose into base letter plus accent. Applied after lower-casing. */
const SPECIAL: Record<string, string> = {
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  đ: 'd',
  ð: 'd',
  þ: 'th',
  ł: 'l',
  ı: 'i',
  '&': ' and ',
}

const APOSTROPHES = /['’‘ʼ`´]/g

/**
 * Rules, in order: lower-case; (ascii) map special letters and "&"; (ascii) decompose with NFKD and
 * drop accents, then keep only a-z and 0-9; (unicode) compose with NFKC and keep letters, marks and
 * numbers of any script; apostrophes are deleted; every other run of characters becomes one separator;
 * separators are trimmed from both ends; an optional length limit cuts at a separator where possible.
 */
export function slugify(text: string, o: SlugOptions = DEFAULT_SLUG): string {
  assertTextSize(text)
  let s = text.toLowerCase().replace(APOSTROPHES, '')
  let keep: RegExp
  if (o.charset === 'ascii') {
    s = s.replace(/[ßæœøđðþłı&]/g, (c) => SPECIAL[c] as string)
    s = s.normalize('NFKD').replace(/\p{M}/gu, '')
    keep = /[^a-z0-9]+/g
  } else {
    s = s.normalize('NFKC')
    keep = /[^\p{L}\p{M}\p{N}]+/gu
  }
  const sep = o.separator
  const marker = '\u0000'
  let out = s.replace(keep, marker).replace(new RegExp(`^${marker}+|${marker}+$`, 'g'), '')
  out = out.split(marker).join(sep)
  if (o.maxLength > 0 && out.length > o.maxLength) {
    const cut = out.slice(0, o.maxLength)
    const atBoundary = sep !== '' && out[o.maxLength] === sep
    const lastSep = sep === '' ? -1 : cut.lastIndexOf(sep)
    out = atBoundary || lastSep <= 0 ? cut : cut.slice(0, lastSep)
    if (sep !== '') out = out.replace(new RegExp(`${sep === '-' ? '-' : '_'}+$`), '')
  }
  if (out === '')
    throw new DevError(
      o.charset === 'ascii'
        ? 'Nothing is left after removing characters that are not Latin letters or digits. Try "Keep letters of any script".'
        : 'The text has no letters or digits to make a slug from.',
    )
  return out
}

/** One slug per non-empty line. Lines that produce nothing are reported, not dropped silently. */
export function slugifyLines(text: string, o: SlugOptions): { out: string; empty: number } {
  let empty = 0
  const lines = text.split(/\r\n|\r|\n/)
  const out = lines.map((l) => {
    if (l.trim() === '') return ''
    try {
      return slugify(l, o)
    } catch {
      empty++
      return ''
    }
  })
  return { out: out.join('\n'), empty }
}
