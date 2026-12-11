import { sniffImage, type ImageKind } from '../pdf/imageinfo'
import {
  computeResize,
  downscaleSteps,
  validateCrop,
  type Rect,
  type ResizeSpec,
  type Size,
} from './dims'
import { ImageError } from './errors'
import { assertPixelBudget, isSupportedInput, MAX_INPUT_PIXELS } from './header'
import { MIME } from './names'

export type OutFormat = 'png' | 'jpeg' | 'webp'

export interface TransformOptions {
  crop?: Rect
  resize?: ResizeSpec
  format: OutFormat | 'same'
  /** 0..1, used for JPEG and WebP. */
  quality: number
  signal?: AbortSignal
}

export interface TransformResult {
  bytes: Uint8Array
  format: OutFormat
  mime: string
  width: number
  height: number
  srcWidth: number
  srcHeight: number
  srcFormat: ImageKind
}

/**
 * Decode, optionally crop and resize, and re-encode an image using the browser's canvas.
 * - EXIF orientation is applied while decoding, so output pixels are upright and carry no EXIF.
 * - Transparent areas become white when the output is JPEG; PNG and WebP keep transparency.
 * - Large downscales are done in halving steps for better quality.
 * - Animated GIF/WebP: only the first frame is used.
 */
export async function transformImage(
  file: Blob & { name?: string },
  opts: TransformOptions,
): Promise<TransformResult> {
  if (opts.signal?.aborted) throw new ImageError('cancelled', 'Cancelled.')
  const name = file.name ?? 'image'
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!isSupportedInput(bytes))
    throw new ImageError(
      'unsupported',
      `"${name}" is not a supported image. Use JPEG, PNG, WebP or GIF.`,
    )
  assertPixelBudget(bytes, name)
  const srcKind = sniffImage(bytes) as ImageKind
  const format: OutFormat =
    opts.format === 'same' ? (srcKind === 'gif' ? 'png' : (srcKind as OutFormat)) : opts.format

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(new Blob([bytes as BlobPart]), {
      imageOrientation: 'from-image',
    })
  } catch {
    throw new ImageError('invalid', `"${name}" could not be read. It may be damaged.`)
  }
  const canvases: HTMLCanvasElement[] = []
  try {
    const src: Size = { width: bitmap.width, height: bitmap.height }
    if (src.width * src.height > MAX_INPUT_PIXELS)
      throw new ImageError(
        'too_large',
        `"${name}" is over the ${MAX_INPUT_PIXELS / 1_000_000} megapixel limit.`,
      )
    const area: Rect = opts.crop ? validateCrop(src, opts.crop) : { x: 0, y: 0, ...src }
    const target = opts.resize
      ? computeResize(area, opts.resize)
      : { width: area.width, height: area.height }

    let from: CanvasImageSource = bitmap
    let sx = area.x
    let sy = area.y
    let sw = area.width
    let sh = area.height
    const steps = downscaleSteps({ width: sw, height: sh }, target)
    let last: HTMLCanvasElement | null = null
    for (const [idx, step] of steps.entries()) {
      if (opts.signal?.aborted) throw new ImageError('cancelled', 'Cancelled.')
      const c = document.createElement('canvas')
      c.width = step.width
      c.height = step.height
      canvases.push(c)
      const ctx = c.getContext('2d')
      if (!ctx) throw new ImageError('unsupported', 'Your browser cannot create a drawing surface.')
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      if (format === 'jpeg' && idx === steps.length - 1) {
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, step.width, step.height)
      }
      ctx.drawImage(from, sx, sy, sw, sh, 0, 0, step.width, step.height)
      from = c
      sx = 0
      sy = 0
      sw = step.width
      sh = step.height
      last = c
    }
    if (!last) throw new ImageError('invalid', 'Nothing to draw.')
    const mime = MIME[format] as string
    const blob = await new Promise<Blob | null>((res) =>
      last.toBlob(res, mime, Math.min(1, Math.max(0.01, opts.quality))),
    )
    if (!blob) throw new ImageError('unsupported', 'Your browser could not encode this image.')
    if (blob.type !== mime)
      throw new ImageError(
        'unsupported',
        `Your browser cannot create ${format.toUpperCase()} images. Choose another output format.`,
      )
    return {
      bytes: new Uint8Array(await blob.arrayBuffer()),
      format,
      mime,
      width: target.width,
      height: target.height,
      srcWidth: src.width,
      srcHeight: src.height,
      srcFormat: srcKind,
    }
  } finally {
    for (const c of canvases) {
      c.width = 0
      c.height = 0
    }
    bitmap.close()
  }
}

/** Natural size of an image as displayed (EXIF orientation applied). */
export async function probeImage(
  file: Blob & { name?: string },
): Promise<Size & { kind: ImageKind }> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!isSupportedInput(bytes))
    throw new ImageError('unsupported', `"${file.name ?? 'image'}" is not a supported image.`)
  assertPixelBudget(bytes, file.name ?? 'image')
  try {
    const bmp = await createImageBitmap(new Blob([bytes as BlobPart]), {
      imageOrientation: 'from-image',
    })
    const size = { width: bmp.width, height: bmp.height, kind: sniffImage(bytes) as ImageKind }
    bmp.close()
    return size
  } catch {
    throw new ImageError(
      'invalid',
      `"${file.name ?? 'image'}" could not be read. It may be damaged.`,
    )
  }
}
