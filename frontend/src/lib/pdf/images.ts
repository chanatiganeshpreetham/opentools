import { PDFDocument } from '@cantoo/pdf-lib'
import { PdfError } from './errors'
import { imageSize, sniffImage } from './imageinfo'
import { LIMITS } from './limits'

export type PageSizeOption = 'match' | 'a4' | 'letter'
const A4: [number, number] = [595.28, 841.89]
const LETTER: [number, number] = [612, 792]
const MARGIN = 36

/**
 * Build a PDF with one image per page. Accepts JPEG and PNG bytes (convert WebP etc. first).
 * 'match': page has the image's aspect ratio, longest side 842 pt, no margin.
 * 'a4' / 'letter': portrait or landscape chosen from the image, image centred inside a 0.5 in margin.
 */
export async function imagesToPdf(images: Uint8Array[], size: PageSizeOption): Promise<Uint8Array> {
  if (images.length === 0) throw new PdfError('range', 'Add at least one image.')
  const doc = await PDFDocument.create()
  for (const bytes of images) {
    const kind = sniffImage(bytes)
    if (kind !== 'jpeg' && kind !== 'png')
      throw new PdfError('unsupported', 'Only JPEG and PNG images can be embedded.')
    const dim = imageSize(bytes)
    if (dim.width * dim.height > LIMITS.maxImagePixels)
      throw new PdfError(
        'too_large',
        `An image is larger than ${LIMITS.maxImagePixels / 1_000_000} megapixels.`,
      )
    let img
    try {
      img = kind === 'jpeg' ? await doc.embedJpg(bytes) : await doc.embedPng(bytes)
    } catch {
      throw new PdfError('invalid', 'An image could not be read. It may be damaged.')
    }
    const landscape = img.width > img.height
    let pw: number, ph: number, margin: number
    if (size === 'match') {
      const scale = 841.89 / Math.max(img.width, img.height)
      pw = img.width * scale
      ph = img.height * scale
      margin = 0
    } else {
      const base = size === 'a4' ? A4 : LETTER
      ;[pw, ph] = landscape ? [base[1], base[0]] : base
      margin = MARGIN
    }
    const fit = Math.min((pw - 2 * margin) / img.width, (ph - 2 * margin) / img.height)
    const w = img.width * fit
    const h = img.height * fit
    const page = doc.addPage([pw, ph])
    page.drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h })
  }
  return doc.save()
}
