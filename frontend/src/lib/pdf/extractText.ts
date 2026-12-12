import { PdfError } from './errors'
import { parsePageSpec } from './ranges'

/** The few pdf.js members used here, so the logic can be tested without a browser. */
export interface TextDocLike {
  numPages: number
  getPage(n: number): Promise<{ getTextContent(): Promise<{ items: unknown[] }> }>
}

export interface PageText {
  /** 1-based page number. */
  page: number
  text: string
}

export interface ExtractOptions {
  /** Page spec such as "1-3,5"; empty means all pages. */
  spec: string
  /** Write "--- Page N ---" lines between pages. */
  markers: boolean
  signal?: AbortSignal
  onProgress?: (done: number, total: number) => void
}

export interface ExtractResult {
  pages: PageText[]
  text: string
  /** Pages with no text at all (typically scanned images). */
  emptyPages: number[]
  /** Pages where most characters look like encoding junk (U+FFFD or private-use). */
  garbledPages: number[]
  status: 'ok' | 'no-text'
  warnings: string[]
}

interface ItemLike {
  str?: unknown
  hasEOL?: unknown
}

/** Joins pdf.js text items; a line break follows each item pdf.js marks as ending a line. */
export function assemblePageText(items: unknown[]): string {
  let out = ''
  for (const raw of items) {
    const it = (raw ?? {}) as ItemLike
    if (typeof it.str !== 'string') continue // marked-content items carry no text
    out += it.str
    if (it.hasEOL === true) out += '\n'
  }
  return out.replace(/\n+$/, '').replace(/[ \t]+$/gm, '')
}

const PUA_OR_REPLACEMENT = /[-�]/g

/** True when more than 30% of the non-space characters are private-use or replacement characters. */
export function looksGarbled(text: string): boolean {
  const visible = text.replace(/\s/g, '')
  if (visible.length < 5) return false
  return (visible.match(PUA_OR_REPLACEMENT)?.length ?? 0) / visible.length > 0.3
}

const list = (nums: number[]) =>
  nums.length > 12
    ? `${nums.slice(0, 12).join(', ')} and ${nums.length - 12} more`
    : nums.join(', ')

export async function extractText(doc: TextDocLike, o: ExtractOptions): Promise<ExtractResult> {
  const n = doc.numPages
  const idx = o.spec.trim() ? parsePageSpec(o.spec, n) : Array.from({ length: n }, (_, i) => i)
  const pages: PageText[] = []
  for (const [k, i] of idx.entries()) {
    if (o.signal?.aborted) throw new PdfError('cancelled', 'Cancelled.')
    const page = await doc.getPage(i + 1)
    const content = await page.getTextContent()
    pages.push({ page: i + 1, text: assemblePageText(content.items) })
    o.onProgress?.(k + 1, idx.length)
  }
  const emptyPages = pages.filter((p) => p.text.trim() === '').map((p) => p.page)
  const garbledPages = pages.filter((p) => looksGarbled(p.text)).map((p) => p.page)
  const warnings: string[] = []
  const status = emptyPages.length === pages.length ? 'no-text' : 'ok'
  if (status === 'no-text')
    warnings.push(
      'This PDF has no selectable text. It is probably scanned images of pages. OpenTools cannot read text from images (there is no OCR), so there is nothing to extract.',
    )
  else if (emptyPages.length)
    warnings.push(
      `${emptyPages.length === 1 ? 'Page' : 'Pages'} ${list(emptyPages)} ${emptyPages.length === 1 ? 'has' : 'have'} no selectable text and may be scanned images.`,
    )
  if (garbledPages.length)
    warnings.push(
      `Text on ${garbledPages.length === 1 ? 'page' : 'pages'} ${list(garbledPages)} may be unreadable: the PDF's fonts do not map characters to real letters.`,
    )
  const text = o.markers
    ? pages.map((p) => `--- Page ${p.page} ---\n${p.text}`).join('\n\n')
    : pages.map((p) => p.text).join('\n\n')
  return { pages, text, emptyPages, garbledPages, status, warnings }
}
