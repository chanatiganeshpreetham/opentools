import { degrees, EncryptedPDFError, PDFDocument } from '@cantoo/pdf-lib'
import { PdfError } from './errors'
import { LIMITS } from './limits'
import { parseGroups, parseOrder, parsePageSpec } from './ranges'

export type Rotation = 90 | 180 | 270

/** Load a PDF, translating library failures into user-facing errors. */
export async function loadPdf(bytes: Uint8Array): Promise<PDFDocument> {
  if (bytes.length === 0) throw new PdfError('empty', 'The file is empty.')
  if (!looksComplete(bytes))
    throw new PdfError(
      'invalid',
      'This PDF looks incomplete (it may have been cut off during download).',
    )
  let doc: PDFDocument
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false })
  } catch (e) {
    if (e instanceof EncryptedPDFError || (e instanceof Error && /is encrypted/i.test(e.message)))
      throw new PdfError(
        'encrypted',
        'This PDF is password-protected. Use Unlock PDF to remove the password first, then try again.',
      )
    throw new PdfError('invalid', 'This file is not a readable PDF. It may be damaged.')
  }
  const n = doc.getPageCount()
  if (n === 0) throw new PdfError('empty', 'This PDF has no pages.')
  if (n > LIMITS.maxPages)
    throw new PdfError(
      'too_large',
      `PDFs over ${LIMITS.maxPages} pages are not supported in the browser.`,
    )
  return doc
}

/**
 * The library silently "recovers" truncated files, which can drop content. Require a cross-reference
 * trailer (`startxref`) near the end of the file, as every complete PDF has.
 */
function looksComplete(bytes: Uint8Array): boolean {
  const tail = bytes.subarray(Math.max(0, bytes.length - 4096))
  return new TextDecoder('latin1').decode(tail).includes('startxref')
}

export async function getPageCount(bytes: Uint8Array): Promise<number> {
  return (await loadPdf(bytes)).getPageCount()
}

async function copyInto(target: PDFDocument, source: PDFDocument, indices: number[]) {
  const pages = await target.copyPages(source, indices)
  for (const p of pages) target.addPage(p)
}

async function save(doc: PDFDocument): Promise<Uint8Array> {
  return doc.save()
}

/** Merge PDFs in the given order. Each input keeps its page order. */
export async function mergePdfs(inputs: Uint8Array[]): Promise<Uint8Array> {
  if (inputs.length < 2) throw new PdfError('range', 'Add at least two PDF files to merge.')
  const out = await PDFDocument.create()
  let total = 0
  for (const bytes of inputs) {
    const src = await loadPdf(bytes)
    total += src.getPageCount()
    if (total > LIMITS.maxPages)
      throw new PdfError('too_large', `Merged result would exceed ${LIMITS.maxPages} pages.`)
    await copyInto(out, src, src.getPageIndices())
  }
  return save(out)
}

/** Build a new PDF containing the given 0-based pages, in the given order. */
export async function extractPages(src: PDFDocument, indices: number[]): Promise<Uint8Array> {
  const out = await PDFDocument.create()
  await copyInto(out, src, indices)
  return save(out)
}

export type SplitMode = 'ranges' | 'selected' | 'each'
export interface SplitPart {
  name: string
  bytes: Uint8Array
}

/**
 * ranges   -> one PDF per comma-separated part ("1-3,5" gives two files)
 * selected -> one PDF containing all listed pages, in the order written
 * each     -> one PDF per page
 */
export async function splitPdf(
  bytes: Uint8Array,
  mode: SplitMode,
  spec = '',
): Promise<SplitPart[]> {
  const src = await loadPdf(bytes)
  const n = src.getPageCount()
  if (mode === 'each') {
    const parts: SplitPart[] = []
    for (let i = 0; i < n; i++)
      parts.push({ name: `page-${pad(i + 1, n)}.pdf`, bytes: await extractPages(src, [i]) })
    return parts
  }
  if (mode === 'selected') {
    const idx = parsePageSpec(spec, n, { allowDuplicates: true })
    return [{ name: 'selected-pages.pdf', bytes: await extractPages(src, idx) }]
  }
  const groups = parseGroups(spec, n)
  const parts: SplitPart[] = []
  for (const [k, g] of groups.entries()) {
    const label =
      g.length === 1 ? `${(g[0] ?? 0) + 1}` : `${(g[0] ?? 0) + 1}-${(g[g.length - 1] ?? 0) + 1}`
    parts.push({ name: `part-${k + 1}-pages-${label}.pdf`, bytes: await extractPages(src, g) })
  }
  return parts
}

function pad(n: number, total: number): string {
  return String(n).padStart(String(total).length, '0')
}

/** Rotate the given pages (all when `spec` is empty) clockwise by `angle`, added to any existing rotation. */
export async function rotatePdf(
  bytes: Uint8Array,
  angle: Rotation,
  spec = '',
): Promise<Uint8Array> {
  const doc = await loadPdf(bytes)
  const n = doc.getPageCount()
  const idx = spec.trim() ? parsePageSpec(spec, n) : doc.getPageIndices()
  for (const i of idx) {
    const page = doc.getPage(i)
    page.setRotation(degrees((((page.getRotation().angle + angle) % 360) + 360) % 360))
  }
  return save(doc)
}

/** New order given as a page list that must contain every page exactly once, e.g. "3,1,2". */
export async function reorderPdf(bytes: Uint8Array, spec: string): Promise<Uint8Array> {
  const src = await loadPdf(bytes)
  const order = parseOrder(spec, src.getPageCount())
  return extractPages(src, order)
}

/** Remove the listed pages. At least one page must remain. */
export async function deletePages(bytes: Uint8Array, spec: string): Promise<Uint8Array> {
  const src = await loadPdf(bytes)
  const n = src.getPageCount()
  const remove = new Set(parsePageSpec(spec, n))
  const keep = src.getPageIndices().filter((i) => !remove.has(i))
  if (keep.length === 0)
    throw new PdfError('range', 'You cannot delete every page. Keep at least one page.')
  return extractPages(src, keep)
}
