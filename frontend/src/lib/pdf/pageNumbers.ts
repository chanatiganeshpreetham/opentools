import { degrees, StandardFonts } from '@cantoo/pdf-lib'
import { PdfError } from './errors'
import { loadPdf } from './ops'
import { parsePageSpec } from './ranges'

export type NumberFormat = 'n' | 'page-n' | 'n-of-total' | 'page-n-of-total'
export type Vertical = 'bottom' | 'top'
export type Horizontal = 'left' | 'center' | 'right'

export interface PageNumberOptions {
  format: NumberFormat
  vertical: Vertical
  horizontal: Horizontal
  /** The number shown on the first numbered page. */
  startAt: number
  /** Pages to number, e.g. "2-" to skip a cover page; empty means every page. */
  spec: string
  /** Font size in points. */
  size: number
  /** Distance from the page edge in points. */
  margin: number
}

export const DEFAULT_PAGE_NUMBER_OPTIONS: PageNumberOptions = {
  format: 'n',
  vertical: 'bottom',
  horizontal: 'center',
  startAt: 1,
  spec: '',
  size: 10,
  margin: 36,
}

export function labelFor(format: NumberFormat, n: number, total: number): string {
  switch (format) {
    case 'n':
      return String(n)
    case 'page-n':
      return `Page ${n}`
    case 'n-of-total':
      return `${n} of ${total}`
    case 'page-n-of-total':
      return `Page ${n} of ${total}`
  }
}

/**
 * Position of the text's baseline start on the DISPLAYED page (origin bottom-left, after /Rotate),
 * and the same point in unrotated user space. `box` is the visible (crop) box.
 */
export function placeText(
  box: { x: number; y: number; width: number; height: number },
  rotation: number,
  o: Pick<PageNumberOptions, 'vertical' | 'horizontal' | 'margin' | 'size'>,
  textWidth: number,
): { display: { x: number; y: number }; user: { x: number; y: number }; angle: number } {
  const r = (((Math.round(rotation / 90) * 90) % 360) + 360) % 360
  const sideways = r === 90 || r === 270
  const dw = sideways ? box.height : box.width
  const dh = sideways ? box.width : box.height
  const dx =
    o.horizontal === 'left'
      ? o.margin
      : o.horizontal === 'right'
        ? dw - o.margin - textWidth
        : (dw - textWidth) / 2
  const dy = o.vertical === 'bottom' ? o.margin : dh - o.margin - o.size * 0.72 // ~cap height
  let ux: number
  let uy: number
  if (r === 0) [ux, uy] = [dx, dy]
  else if (r === 90) [ux, uy] = [box.width - dy, dx]
  else if (r === 180) [ux, uy] = [box.width - dx, box.height - dy]
  else [ux, uy] = [dy, box.height - dx]
  return {
    display: { x: dx, y: dy },
    user: { x: box.x + ux, y: box.y + uy },
    angle: r,
  }
}

/** Adds page numbers in black Helvetica. Numbers are upright on pages with /Rotate set. */
export async function addPageNumbers(
  bytes: Uint8Array,
  o: PageNumberOptions,
): Promise<{ bytes: Uint8Array; numbered: number; first: number; last: number }> {
  if (!Number.isInteger(o.startAt) || o.startAt < 0 || o.startAt > 999_999)
    throw new PdfError('range', 'The starting number must be a whole number from 0 to 999999.')
  if (!(o.size >= 6 && o.size <= 72)) throw new PdfError('range', 'Font size must be 6 to 72.')
  if (!(o.margin >= 0 && o.margin <= 300)) throw new PdfError('range', 'Margin must be 0 to 300.')
  const doc = await loadPdf(bytes)
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const n = doc.getPageCount()
  const idx = o.spec.trim() ? parsePageSpec(o.spec, n) : doc.getPageIndices()
  idx.sort((a, b) => a - b)
  const last = o.startAt + idx.length - 1
  idx.forEach((pageIndex, k) => {
    const page = doc.getPage(pageIndex)
    const label = labelFor(o.format, o.startAt + k, last)
    const box = page.getCropBox()
    const rotation = page.getRotation().angle
    const width = font.widthOfTextAtSize(label, o.size)
    const p = placeText(box, rotation, o, width)
    page.drawText(label, { x: p.user.x, y: p.user.y, size: o.size, font, rotate: degrees(p.angle) })
  })
  return { bytes: await doc.save(), numbered: idx.length, first: o.startAt, last }
}
