import { PDFDocument } from '@cantoo/pdf-lib'
import { PdfError } from './errors'
import { extractPages, loadPdf, type SplitPart } from './ops'

export interface SizeSplit {
  parts: SplitPart[]
  /** 1-based pages that are larger than the limit on their own (each is still written, alone). */
  oversize: number[]
}

/**
 * Split into consecutive parts, each as many pages as fit under `maxBytes` (the real saved file size).
 * Page order is preserved and no page is dropped or duplicated. A single page larger than the limit gets its
 * own part and is reported in `oversize`, since a page cannot be divided.
 * Shared resources (fonts, images) are copied into every part that uses them, so the parts together can be
 * larger than the original.
 */
export async function splitBySize(bytes: Uint8Array, maxBytes: number): Promise<SizeSplit> {
  if (!Number.isFinite(maxBytes) || maxBytes < 1024)
    throw new PdfError('range', 'Enter a size of at least 1 KB.')
  const src = await loadPdf(bytes)
  const n = src.getPageCount()
  const sizeOf = async (from: number, count: number) => {
    const idx = Array.from({ length: count }, (_, k) => from + k)
    return (await extractPages(src, idx)).length
  }
  const parts: SplitPart[] = []
  const oversize: number[] = []
  let start = 0
  while (start < n) {
    // Largest count in [1, n-start] whose saved size fits; sizes grow with the page count, so search by doubling then bisection.
    const remaining = n - start
    let lo = 1 // known to be written even if too big
    const first = await sizeOf(start, 1)
    if (first <= maxBytes) {
      let hi = 2
      while (hi <= remaining && (await sizeOf(start, hi)) <= maxBytes) {
        lo = hi
        hi *= 2
      }
      hi = Math.min(hi, remaining + 1)
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1
        if ((await sizeOf(start, mid)) <= maxBytes) lo = mid
        else hi = mid
      }
    } else {
      oversize.push(start + 1)
    }
    const idx = Array.from({ length: lo }, (_, k) => start + k)
    const label = lo === 1 ? `${start + 1}` : `${start + 1}-${start + lo}`
    parts.push({
      name: `part-${parts.length + 1}-pages-${label}.pdf`,
      bytes: await extractPages(src, idx),
    })
    start += lo
  }
  return { parts, oversize }
}

export type Unit = 'pt' | 'mm' | 'in'
const PER_UNIT: Record<Unit, number> = { pt: 1, mm: 72 / 25.4, in: 72 }

export interface Margins {
  top: number
  right: number
  bottom: number
  left: number
}

/** Margins as seen on screen, converted to the page's unrotated user space for /Rotate 0, 90, 180 or 270. */
export function toUserSpace(
  m: Margins,
  rotation: number,
): { l: number; r: number; t: number; b: number } {
  switch (((rotation % 360) + 360) % 360) {
    case 90:
      return { l: m.top, t: m.right, r: m.bottom, b: m.left }
    case 180:
      return { l: m.right, r: m.left, t: m.bottom, b: m.top }
    case 270:
      return { l: m.bottom, t: m.left, r: m.top, b: m.right }
    default:
      return { l: m.left, r: m.right, t: m.top, b: m.bottom }
  }
}

/**
 * Crop by setting the visible area (CropBox) of the chosen pages (all when `pages` is undefined).
 * Nothing is deleted from the file: the hidden content is still inside it, and the original MediaBox is kept.
 */
export async function cropPdf(
  bytes: Uint8Array,
  margins: Margins,
  unit: Unit,
  pages?: number[],
): Promise<Uint8Array> {
  const vals = [margins.top, margins.right, margins.bottom, margins.left]
  if (vals.some((v) => !Number.isFinite(v) || v < 0))
    throw new PdfError('range', 'Margins must be numbers that are 0 or more.')
  const k = PER_UNIT[unit]
  const mm: Margins = {
    top: margins.top * k,
    right: margins.right * k,
    bottom: margins.bottom * k,
    left: margins.left * k,
  }
  const doc: PDFDocument = await loadPdf(bytes)
  const targets = pages ?? doc.getPageIndices()
  for (const i of targets) {
    const page = doc.getPage(i)
    const box = page.getCropBox()
    const u = toUserSpace(mm, page.getRotation().angle)
    const w = box.width - u.l - u.r
    const h = box.height - u.t - u.b
    if (w < 1 || h < 1)
      throw new PdfError(
        'range',
        `Page ${i + 1} would have nothing left after cropping. Use smaller margins.`,
      )
    page.setCropBox(box.x + u.l, box.y + u.b, w, h)
  }
  return doc.save()
}
