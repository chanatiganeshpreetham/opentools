/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into number arrays and DOM refs checked just above; `noUncheckedIndexedAccess` makes `!` the least noisy form in this numeric code */
import {
  PDFArray,
  PDFRawStream,
  PDFRef,
  PDFStream,
  decodePDFRawStream,
  type PDFPage,
} from '@cantoo/pdf-lib'

/** Number for a content stream: no exponent, no "-0", at most 4 decimals. */
export function n(v: number): string {
  if (!Number.isFinite(v)) return '0'
  const s = (Math.round(v * 10000) / 10000).toFixed(4).replace(/\.?0+$/, '')
  return s === '-0' || s === '' ? '0' : s
}
export const nums = (...v: number[]) => v.map(n).join(' ')

/**
 * Net number of unclosed `q` operators in a page's existing content (q minus Q), read with a small tokenizer that skips
 * strings, comments and inline images. Null when the content cannot be decoded; the caller then says so.
 */
export function graphicsDepth(page: PDFPage): number | null {
  try {
    const ctx = page.doc.context
    const contents = page.node.Contents()
    const streams: PDFStream[] = []
    const add = (o: unknown) => {
      const v = o instanceof PDFRef ? ctx.lookup(o) : o
      if (v instanceof PDFArray) for (let i = 0; i < v.size(); i++) add(v.get(i))
      else if (v instanceof PDFStream) streams.push(v)
    }
    add(contents)
    let depth = 0
    for (const s of streams) {
      const data = s instanceof PDFRawStream ? decodePDFRawStream(s).decode() : s.getContents()
      depth += scanDepth(data)
    }
    return depth
  } catch {
    return null
  }
}

const WS = new Set([0, 9, 10, 12, 13, 32])
const DELIM = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25])

export function scanDepth(b: Uint8Array): number {
  let depth = 0
  const len = b.length
  let i = 0
  while (i < len) {
    const c = b[i]!
    if (WS.has(c)) i++
    else if (c === 0x25) {
      while (i < len && b[i] !== 10 && b[i] !== 13) i++
    } else if (c === 0x28) {
      let d = 1
      i++
      while (i < len && d > 0) {
        if (b[i] === 0x5c) i++
        else if (b[i] === 0x28) d++
        else if (b[i] === 0x29) d--
        i++
      }
    } else if (c === 0x3c && b[i + 1] !== 0x3c) {
      while (i < len && b[i] !== 0x3e) i++
      i++
    } else if (c === 0x2f) {
      i++
      while (i < len && !WS.has(b[i]!) && !DELIM.has(b[i]!)) i++
    } else if (DELIM.has(c)) i++
    else {
      const st = i
      while (i < len && !WS.has(b[i]!) && !DELIM.has(b[i]!)) i++
      const len2 = i - st
      if (len2 === 1 && b[st] === 0x71) depth++
      else if (len2 === 1 && b[st] === 0x51) depth--
      else if (len2 === 2 && b[st] === 0x42 && b[st + 1] === 0x49) {
        // inline image: skip to a standalone EI
        while (i < len) {
          if (
            b[i] === 0x45 &&
            b[i + 1] === 0x49 &&
            WS.has(b[i - 1] ?? 32) &&
            (i + 2 >= len || WS.has(b[i + 2]!))
          ) {
            i += 2
            break
          }
          i++
        }
      }
    }
  }
  return depth
}
