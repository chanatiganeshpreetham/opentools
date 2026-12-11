import { ImageError } from './errors'

export const MAX_OUTPUT_PIXELS = 100_000_000
export const MAX_SIDE = 32_767

export type ResizeSpec =
  | { mode: 'exact'; width?: number; height?: number; keepAspect: boolean }
  | { mode: 'percent'; percent: number }
  | { mode: 'fit'; maxWidth?: number; maxHeight?: number; allowUpscale: boolean }

export interface Size {
  width: number
  height: number
}
export interface Rect extends Size {
  x: number
  y: number
}

function positiveInt(v: number | undefined, label: string): number | undefined {
  if (v === undefined || Number.isNaN(v)) return undefined
  if (!Number.isFinite(v) || v < 1 || !Number.isInteger(v))
    throw new ImageError('range', `${label} must be a whole number of at least 1 pixel.`)
  return v
}

function checked(width: number, height: number): Size {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  if (w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_OUTPUT_PIXELS)
    throw new ImageError(
      'too_large',
      `The result would be ${w}×${h} pixels. The limit is ${MAX_OUTPUT_PIXELS / 1_000_000} megapixels.`,
    )
  return { width: w, height: h }
}

/** Target size for a resize request. Throws ImageError('range') for unusable input. */
export function computeResize(src: Size, spec: ResizeSpec): Size {
  if (spec.mode === 'percent') {
    if (!Number.isFinite(spec.percent) || spec.percent <= 0)
      throw new ImageError('range', 'Enter a percentage greater than 0.')
    return checked((src.width * spec.percent) / 100, (src.height * spec.percent) / 100)
  }
  if (spec.mode === 'exact') {
    const w = positiveInt(spec.width, 'Width')
    const h = positiveInt(spec.height, 'Height')
    if (w === undefined && h === undefined)
      throw new ImageError('range', 'Enter a width, a height, or both.')
    if (!spec.keepAspect) {
      if (w === undefined || h === undefined)
        throw new ImageError('range', 'Enter both width and height, or keep the aspect ratio.')
      return checked(w, h)
    }
    if (w !== undefined && h !== undefined) {
      const scale = Math.min(w / src.width, h / src.height)
      return checked(src.width * scale, src.height * scale)
    }
    if (w !== undefined) return checked(w, (src.height * w) / src.width)
    return checked((src.width * (h as number)) / src.height, h as number)
  }
  const mw = positiveInt(spec.maxWidth, 'Maximum width')
  const mh = positiveInt(spec.maxHeight, 'Maximum height')
  if (mw === undefined && mh === undefined)
    throw new ImageError('range', 'Enter a maximum width, a maximum height, or both.')
  let scale = Math.min(
    mw === undefined ? Infinity : mw / src.width,
    mh === undefined ? Infinity : mh / src.height,
  )
  if (!spec.allowUpscale) scale = Math.min(scale, 1)
  return checked(src.width * scale, src.height * scale)
}

/** Validate a crop rectangle against the image bounds. */
export function validateCrop(src: Size, r: Rect): Rect {
  for (const [label, v] of [
    ['X', r.x],
    ['Y', r.y],
    ['Width', r.width],
    ['Height', r.height],
  ] as const) {
    if (!Number.isInteger(v)) throw new ImageError('range', `${label} must be a whole number.`)
  }
  if (r.x < 0 || r.y < 0) throw new ImageError('range', 'The crop area starts outside the image.')
  if (r.width < 1 || r.height < 1)
    throw new ImageError('range', 'The crop area must be at least 1×1 pixel.')
  if (r.x + r.width > src.width || r.y + r.height > src.height)
    throw new ImageError(
      'range',
      `The crop area goes outside the image (${src.width}×${src.height}).`,
    )
  return r
}

/** Largest centred rectangle with the given aspect ratio (w:h) that fits in the image. */
export function centeredAspectRect(src: Size, aspectW: number, aspectH: number): Rect {
  if (!(aspectW > 0 && aspectH > 0)) throw new ImageError('range', 'Invalid aspect ratio.')
  let w = src.width
  let h = Math.round((w * aspectH) / aspectW)
  if (h > src.height) {
    h = src.height
    w = Math.round((h * aspectW) / aspectH)
  }
  w = Math.max(1, Math.min(w, src.width))
  h = Math.max(1, Math.min(h, src.height))
  return {
    x: Math.floor((src.width - w) / 2),
    y: Math.floor((src.height - h) / 2),
    width: w,
    height: h,
  }
}

/** Intermediate sizes for high-quality downscaling by repeated halving. */
export function downscaleSteps(from: Size, to: Size): Size[] {
  const steps: Size[] = []
  let w = from.width
  let h = from.height
  while (w / 2 >= to.width && h / 2 >= to.height) {
    w = Math.floor(w / 2)
    h = Math.floor(h / 2)
    steps.push({ width: w, height: h })
  }
  steps.push(to)
  return steps
}
