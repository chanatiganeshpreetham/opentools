import { sniffImage } from '../pdf/imageinfo'
import { ImageError } from './errors'
import { assertPixelBudget, isSupportedInput } from './header'
import { MIME } from './names'
import type { Pixels } from './orient'
import type { OutFormat } from './process'

/** getImageData needs 4 bytes per pixel, so this is lower than the decode limit. */
export const MAX_EDIT_PIXELS = 40_000_000

/** Decode with EXIF orientation applied and return RGBA pixels. */
export async function loadPixels(file: Blob & { name?: string }): Promise<Pixels> {
  const name = file.name ?? 'image'
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!isSupportedInput(bytes))
    throw new ImageError(
      'unsupported',
      `"${name}" is not a supported image. Use JPEG, PNG, WebP or GIF.`,
    )
  assertPixelBudget(bytes, name)
  let bmp: ImageBitmap
  try {
    bmp = await createImageBitmap(new Blob([bytes as BlobPart]), { imageOrientation: 'from-image' })
  } catch {
    throw new ImageError('invalid', `"${name}" could not be read. It may be damaged.`)
  }
  try {
    if (bmp.width * bmp.height > MAX_EDIT_PIXELS)
      throw new ImageError(
        'too_large',
        `"${name}" is over ${MAX_EDIT_PIXELS / 1_000_000} megapixels, the limit for this tool.`,
      )
    const c = document.createElement('canvas')
    c.width = bmp.width
    c.height = bmp.height
    const ctx = c.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new ImageError('unsupported', 'Your browser cannot create a drawing surface.')
    ctx.drawImage(bmp, 0, 0)
    const d = ctx.getImageData(0, 0, c.width, c.height)
    c.width = 0
    c.height = 0
    return { width: d.width, height: d.height, data: d.data }
  } finally {
    bmp.close()
  }
}

export async function encodePixels(
  p: Pixels,
  format: OutFormat,
  quality: number,
): Promise<{ bytes: Uint8Array; mime: string }> {
  const c = document.createElement('canvas')
  c.width = p.width
  c.height = p.height
  const ctx = c.getContext('2d')
  if (!ctx) throw new ImageError('unsupported', 'Your browser cannot create a drawing surface.')
  if (format === 'jpeg') {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, p.width, p.height)
    const tmp = document.createElement('canvas')
    tmp.width = p.width
    tmp.height = p.height
    tmp
      .getContext('2d')
      ?.putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0)
    ctx.drawImage(tmp, 0, 0)
    tmp.width = 0
    tmp.height = 0
  } else ctx.putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0)
  const mime = MIME[format] as string
  const blob = await new Promise<Blob | null>((res) =>
    c.toBlob(res, mime, Math.min(1, Math.max(0.01, quality))),
  )
  c.width = 0
  c.height = 0
  if (!blob) throw new ImageError('unsupported', 'Your browser could not encode this image.')
  if (blob.type !== mime)
    throw new ImageError(
      'unsupported',
      `Your browser cannot create ${format.toUpperCase()} images. Choose another output format.`,
    )
  return { bytes: new Uint8Array(await blob.arrayBuffer()), mime }
}

export const sourceFormat = (bytes: Uint8Array): OutFormat => {
  const k = sniffImage(bytes)
  return k === 'jpeg' || k === 'webp' ? k : 'png'
}
