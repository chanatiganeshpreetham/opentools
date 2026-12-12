import { assertTextSize } from './errors'
import charrefs from './charrefs.json'
import table from './entities.table.json'

const NAMED = table as Record<string, string>
const INVALID_REFS = charrefs.invalidCharrefs as Record<string, string>
const INVALID_CODEPOINTS = new Set<number>(charrefs.invalidCodepoints)
const REF = /&(#[0-9]+;?|#[xX][0-9a-fA-F]+;?|[^\t\n\f <&#;]{1,32};?)/g

export interface Decoded {
  text: string
  /** References that were not valid and were left in place (unknown names) or replaced (bad numbers). */
  problems: string[]
}

/**
 * Decode HTML character references following the HTML5 rules (the table published by WHATWG, including the
 * legacy names that work without a semicolon, the Windows-1252 remapping of numbers 128-159, and U+FFFD for
 * out-of-range numbers). Works on plain strings only; no DOM and no markup is ever interpreted.
 */
export function decodeEntities(input: string): Decoded {
  assertTextSize(input)
  const problems: string[] = []
  const text = input.replace(REF, (whole, s: string) => {
    if (s[0] === '#') {
      const num =
        s[1] === 'x' || s[1] === 'X'
          ? parseInt(s.slice(2).replace(/;$/, ''), 16)
          : parseInt(s.slice(1).replace(/;$/, ''), 10)
      const fixed = INVALID_REFS[String(num)]
      if (fixed !== undefined) {
        problems.push(whole)
        return fixed
      }
      if ((num >= 0xd800 && num <= 0xdfff) || num > 0x10ffff) {
        problems.push(whole)
        return '�'
      }
      if (INVALID_CODEPOINTS.has(num)) {
        problems.push(whole)
        return ''
      }
      return String.fromCodePoint(num)
    }
    const direct = NAMED[s]
    if (direct !== undefined) return direct
    // longest known prefix, as the standard requires for names without a closing semicolon
    for (let x = s.length - 1; x > 1; x--) {
      const v = NAMED[s.slice(0, x)]
      if (v !== undefined) return v + s.slice(x)
    }
    problems.push(whole)
    return whole
  })
  return { text, problems }
}

export type EncodeMode = 'basic' | 'ascii'

/**
 * basic: & < > " ' become &amp; &lt; &gt; &quot; &#x27;  (same set as Python's html.escape).
 * ascii: additionally every non-ASCII character becomes a hexadecimal reference such as &#x1F600;.
 * Lone surrogates (invalid text) cannot be represented and are reported by throwing a RangeError.
 */
export function encodeEntities(text: string, mode: EncodeMode = 'basic'): string {
  assertTextSize(text)
  let out = ''
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number
    if (cp >= 0xd800 && cp <= 0xdfff)
      throw new RangeError('The text contains an unpaired surrogate and cannot be encoded.')
    if (ch === '&') out += '&amp;'
    else if (ch === '<') out += '&lt;'
    else if (ch === '>') out += '&gt;'
    else if (ch === '"') out += '&quot;'
    else if (ch === "'") out += '&#x27;'
    else if (mode === 'ascii' && cp > 127) out += `&#x${cp.toString(16).toUpperCase()};`
    else out += ch
  }
  return out
}
