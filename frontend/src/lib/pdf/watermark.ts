import { degrees, grayscale, StandardFonts } from '@cantoo/pdf-lib'
import { PdfError } from './errors'
import { loadPdf } from './ops'
import { parsePageSpec } from './ranges'

export interface WatermarkOptions {
  text: string
  /** Counter-clockwise angle on the displayed page: 0, 45 or -45 (clockwise). */
  angle: 0 | 45 | -45
  /** 5 to 100 percent. */
  opacity: number
  /** Font size in points. */
  size: number
  /** 0 (black) to 1 (white). */
  gray: number
  /** Pages to mark, e.g. "1-3"; empty means every page. */
  spec: string
}

export const DEFAULT_WATERMARK: WatermarkOptions = {
  text: 'DRAFT',
  angle: 45,
  opacity: 25,
  size: 72,
  gray: 0.5,
  spec: '',
}

/** Point on the DISPLAYED page (origin bottom-left, after /Rotate) to unrotated user space. `box` is the visible box. */
export function displayToUser(
  box: { x: number; y: number; width: number; height: number },
  rotation: number,
  dx: number,
  dy: number,
): { x: number; y: number } {
  const r = (((Math.round(rotation / 90) * 90) % 360) + 360) % 360
  const [ux, uy] =
    r === 0
      ? [dx, dy]
      : r === 90
        ? [box.width - dy, dx]
        : r === 180
          ? [box.width - dx, box.height - dy]
          : [dy, box.height - dx]
  return { x: box.x + ux, y: box.y + uy }
}

/**
 * Stamp text across the middle of the chosen pages in Helvetica. Only the 218 characters of the standard
 * Latin set (WinAnsi) can be drawn with this built-in font; anything else is refused, never replaced.
 * The text is added on top of the page (not behind it) and is real, selectable text.
 */
export async function addWatermark(
  bytes: Uint8Array,
  o: WatermarkOptions,
): Promise<{ bytes: Uint8Array; marked: number; tooWide: number[] }> {
  const text = o.text.replace(/\s+/g, ' ').trim()
  if (text === '') throw new PdfError('range', 'Enter the text to stamp on the pages.')
  if (text.length > 60) throw new PdfError('range', 'The text is limited to 60 characters.')
  if (![0, 45, -45].includes(o.angle))
    throw new PdfError('range', 'The angle must be 0, 45 or -45.')
  if (!(o.opacity >= 5 && o.opacity <= 100))
    throw new PdfError('range', 'Opacity must be 5 to 100 percent.')
  if (!(o.size >= 8 && o.size <= 300)) throw new PdfError('range', 'Font size must be 8 to 300.')
  if (!(o.gray >= 0 && o.gray <= 1)) throw new PdfError('range', 'Shade must be between 0 and 1.')
  const doc = await loadPdf(bytes)
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const supported = new Set(font.getCharacterSet())
  const bad = [...new Set([...text].filter((c) => !supported.has(c.codePointAt(0) as number)))]
  if (bad.length)
    throw new PdfError(
      'invalid',
      `The built-in font cannot draw: ${bad.map((c) => `"${c}"`).join(' ')}. Use letters, digits and punctuation from the standard Western European set (WinAnsi), or remove these characters.`,
    )
  const n = doc.getPageCount()
  const idx = o.spec.trim() ? parsePageSpec(o.spec, n) : doc.getPageIndices()
  const w = font.widthOfTextAtSize(text, o.size)
  const rad = (o.angle * Math.PI) / 180
  const lift = o.size * 0.3 // half of the x-height-ish middle, so the text looks centred on the line
  const tooWide: number[] = []
  for (const i of idx) {
    const page = doc.getPage(i)
    const box = page.getCropBox()
    const r = page.getRotation().angle
    const dw = r % 180 ? box.height : box.width
    const dh = r % 180 ? box.width : box.height
    // the text runs off the displayed page (viewers cut off what is outside)
    const room = o.angle === 0 ? dw : Math.min(dw, dh) * 2 ** 0.5
    if (w > room) tooWide.push(i + 1)
    // start of the baseline so that the middle of the text sits at the centre of the displayed page
    const sx = dw / 2 - ((w / 2) * Math.cos(rad) - lift * Math.sin(rad))
    const sy = dh / 2 - ((w / 2) * Math.sin(rad) + lift * Math.cos(rad))
    const p = displayToUser(box, r, sx, sy)
    page.drawText(text, {
      x: p.x,
      y: p.y,
      size: o.size,
      font,
      color: grayscale(o.gray),
      opacity: o.opacity / 100,
      rotate: degrees(o.angle + r),
    })
  }
  return { bytes: await doc.save(), marked: idx.length, tooWide }
}
