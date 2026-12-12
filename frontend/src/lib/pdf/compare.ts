import { diffLines, type DiffOp } from '../dev/diff'
import type { PageText } from './extractText'

export interface CompareOptions {
  /** Treat runs of spaces and tabs as one space and ignore leading/trailing spaces. */
  ignoreWhitespace: boolean
  ignoreCase: boolean
}

export interface CompareLine {
  type: DiffOp['type']
  text: string
  /** 1-based page in the first PDF (absent for added lines). */
  pageA?: number
  /** 1-based page in the second PDF (absent for removed lines). */
  pageB?: number
}

export interface CompareResult {
  lines: CompareLine[]
  added: number
  removed: number
  unchanged: number
  /** Pages of the first PDF that contain removed lines, and pages of the second with added lines. */
  changedPagesA: number[]
  changedPagesB: number[]
  pagesA: number
  pagesB: number
  /** True when no line differs. */
  identical: boolean
  /**
   * True when lines differ but the text is the same once every space and line break is ignored:
   * the PDFs differ only in line wrapping, spacing or page layout (as far as extracted text shows).
   */
  layoutOnly: boolean
  warnings: string[]
}

interface Flat {
  text: string
  pages: number[]
}

/** Splits page text into non-empty lines and remembers each line's page. */
export function flatten(pages: PageText[]): Flat {
  const lines: string[] = []
  const nums: number[] = []
  for (const p of pages)
    for (const l of p.text.split(/\r\n|\r|\n/)) {
      if (l.trim() === '') continue
      lines.push(l)
      nums.push(p.page)
    }
  return { text: lines.join('\n'), pages: nums }
}

const squash = (s: string) => s.replace(/\s+/g, '')

const uniq = (n: number[]) => [...new Set(n)].sort((a, b) => a - b)

export function comparePages(
  a: PageText[],
  b: PageText[],
  o: CompareOptions = { ignoreWhitespace: true, ignoreCase: false },
): CompareResult {
  const fa = flatten(a)
  const fb = flatten(b)
  const warnings: string[] = []
  const emptyA = fa.pages.length === 0
  const emptyB = fb.pages.length === 0
  if (emptyA && emptyB)
    warnings.push(
      'Neither PDF has selectable text. They are probably scans. This tool compares text only and has no OCR, so it cannot tell whether they match.',
    )
  else if (emptyA || emptyB)
    warnings.push(
      `The ${emptyA ? 'first' : 'second'} PDF has no selectable text (probably a scan), so every line of the other one shows as different. There is no OCR.`,
    )
  if (a.length !== b.length)
    warnings.push(`The PDFs have different page counts (${a.length} and ${b.length}).`)

  const ops = diffLines(fa.text, fb.text, {
    ignoreWhitespace: o.ignoreWhitespace,
    ignoreCase: o.ignoreCase,
  })
  const lines: CompareLine[] = ops.map((op) => ({
    type: op.type,
    text: op.text,
    pageA: op.a === undefined ? undefined : fa.pages[op.a - 1],
    pageB: op.b === undefined ? undefined : fb.pages[op.b - 1],
  }))
  const added = lines.filter((l) => l.type === 'add').length
  const removed = lines.filter((l) => l.type === 'del').length
  const identical = added === 0 && removed === 0
  const norm = (s: string) => (o.ignoreCase ? squash(s).toLowerCase() : squash(s))
  const layoutOnly = !identical && !emptyA && !emptyB && norm(fa.text) === norm(fb.text)
  if (layoutOnly)
    warnings.push(
      'The text is the same once spaces and line breaks are ignored, so the differences are only in how lines are wrapped or spaced.',
    )
  if (identical && !emptyA && !emptyB)
    warnings.push(
      'The extracted text matches. Images, colours, font sizes and layout are not compared, so the PDFs can still look different.',
    )
  return {
    lines,
    added,
    removed,
    unchanged: lines.length - added - removed,
    changedPagesA: uniq(lines.flatMap((l) => (l.type === 'del' && l.pageA ? [l.pageA] : []))),
    changedPagesB: uniq(lines.flatMap((l) => (l.type === 'add' && l.pageB ? [l.pageB] : []))),
    pagesA: a.length,
    pagesB: b.length,
    identical,
    layoutOnly,
    warnings,
  }
}
