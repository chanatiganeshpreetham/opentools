export interface IconImage {
  /** Width and height in pixels (square), 1 to 256. */
  size: number
  /** A complete PNG file of exactly size x size pixels. */
  png: Uint8Array
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** Width and height from a PNG's IHDR, or null if the bytes are not a PNG. */
export function pngSize(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 24 || PNG_SIG.some((v, i) => b[i] !== v)) return null
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (v.getUint32(12) !== 0x49484452) return null // "IHDR"
  return { width: v.getUint32(16), height: v.getUint32(20) }
}

/**
 * Build a Windows ICO file whose images are PNGs (supported by Windows Vista and later, macOS and all browsers).
 * Entries are written in the order given. A size of 256 is stored as 0, as the format requires.
 */
export function buildIco(images: IconImage[]): Uint8Array {
  if (images.length === 0 || images.length > 255)
    throw new RangeError('An icon needs 1 to 255 images.')
  let total = 6 + 16 * images.length
  for (const im of images) {
    if (!Number.isInteger(im.size) || im.size < 1 || im.size > 256)
      throw new RangeError('Icon sizes must be whole numbers from 1 to 256.')
    const dim = pngSize(im.png)
    if (!dim) throw new RangeError('Every icon image must be a PNG file.')
    if (dim.width !== im.size || dim.height !== im.size)
      throw new RangeError(`A ${im.size}x${im.size} entry holds a ${dim.width}x${dim.height} PNG.`)
    total += im.png.length
  }
  const out = new Uint8Array(total)
  const v = new DataView(out.buffer)
  v.setUint16(0, 0, true) // reserved
  v.setUint16(2, 1, true) // type 1 = icon
  v.setUint16(4, images.length, true)
  let offset = 6 + 16 * images.length
  images.forEach((im, i) => {
    const e = 6 + 16 * i
    out[e] = im.size === 256 ? 0 : im.size
    out[e + 1] = im.size === 256 ? 0 : im.size
    out[e + 2] = 0 // no palette
    out[e + 3] = 0
    v.setUint16(e + 4, 1, true) // colour planes
    v.setUint16(e + 6, 32, true) // bits per pixel
    v.setUint32(e + 8, im.png.length, true)
    v.setUint32(e + 12, offset, true)
    out.set(im.png, offset)
    offset += im.png.length
  })
  return out
}
