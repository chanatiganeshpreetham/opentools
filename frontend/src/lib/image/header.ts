import { imageSize, sniffImage, type ImageKind } from '../pdf/imageinfo'
import { ImageError } from './errors'

export const MAX_INPUT_PIXELS = 100_000_000

export type { ImageKind }

const u = (b: Uint8Array, i: number) => b[i] ?? 0

/** Dimensions from the file header only (no decoding), for PNG, JPEG, WebP and GIF. null if unknown. */
export function headerSize(b: Uint8Array): { width: number; height: number } | null {
  const kind = sniffImage(b)
  try {
    if (kind === 'png' || kind === 'jpeg') return imageSize(b)
  } catch {
    return null
  }
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (kind === 'gif' && b.length >= 10)
    return { width: v.getUint16(6, true), height: v.getUint16(8, true) }
  if (kind === 'webp' && b.length >= 30) {
    const fourcc = String.fromCharCode(b[12] ?? 0, b[13] ?? 0, b[14] ?? 0, b[15] ?? 0)
    if (fourcc === 'VP8X') {
      return {
        width: 1 + (u(b, 24) | (u(b, 25) << 8) | (u(b, 26) << 16)),
        height: 1 + (u(b, 27) | (u(b, 28) << 8) | (u(b, 29) << 16)),
      }
    }
    if (fourcc === 'VP8L' && b[20] === 0x2f) {
      const bits = v.getUint32(21, true)
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
    }
    if (fourcc === 'VP8 ')
      return { width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff }
  }
  return null
}

/** Reject files whose declared pixel count is too large, before any decoding (decompression-bomb guard). */
export function assertPixelBudget(b: Uint8Array, name: string): void {
  const s = headerSize(b)
  if (s && (s.width < 1 || s.height < 1))
    throw new ImageError('invalid', `"${name}" has invalid dimensions. It may be damaged.`)
  if (s && s.width * s.height > MAX_INPUT_PIXELS)
    throw new ImageError(
      'too_large',
      `"${name}" is ${s.width}×${s.height} pixels, over the ${MAX_INPUT_PIXELS / 1_000_000} megapixel limit.`,
    )
}

export function isSupportedInput(b: Uint8Array): boolean {
  const k = sniffImage(b)
  return k === 'png' || k === 'jpeg' || k === 'webp' || k === 'gif'
}
