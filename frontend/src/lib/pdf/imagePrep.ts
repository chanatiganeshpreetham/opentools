import { PdfError } from './errors'
import { jpegOrientation, sniffImage } from './imageinfo'
import { LIMITS } from './limits'

/**
 * Turn a user's image file into bytes that imagesToPdf can embed (JPEG or PNG).
 * - PNG and upright JPEG are used as-is (no re-encoding, no quality loss).
 * - JPEG with an EXIF rotation is redrawn upright and re-encoded as JPEG (quality 0.95; lossy).
 * - WebP is decoded by the browser and re-encoded as PNG (lossless).
 */
export async function prepareImage(file: File): Promise<Uint8Array> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const kind = sniffImage(bytes)
  if (kind === 'png') return bytes
  if (kind === 'jpeg' && jpegOrientation(bytes) === 1) return bytes
  if (kind === 'gif' || kind === null)
    throw new PdfError(
      'unsupported',
      `"${file.name}" is not a supported image. Use JPEG, PNG or WebP.`,
    )
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(new Blob([bytes as BlobPart]), {
      imageOrientation: 'from-image',
    })
  } catch {
    throw new PdfError('invalid', `"${file.name}" could not be read. It may be damaged.`)
  }
  try {
    if (bitmap.width * bitmap.height > LIMITS.maxImagePixels)
      throw new PdfError(
        'too_large',
        `"${file.name}" is larger than ${LIMITS.maxImagePixels / 1_000_000} megapixels.`,
      )
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new PdfError('unsupported', 'Your browser cannot create a drawing surface.')
    if (kind === 'jpeg') {
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
    ctx.drawImage(bitmap, 0, 0)
    const blob = await new Promise<Blob | null>((res) =>
      canvas.toBlob(res, kind === 'jpeg' ? 'image/jpeg' : 'image/png', 0.95),
    )
    canvas.width = 0
    if (!blob) throw new PdfError('unsupported', 'Your browser could not convert the image.')
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    bitmap.close()
  }
}
