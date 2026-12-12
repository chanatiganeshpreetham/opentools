export type Orient = 'rotate90' | 'rotate180' | 'rotate270' | 'flipH' | 'flipV'

export interface Pixels {
  width: number
  height: number
  /** RGBA, 4 bytes per pixel, row-major. */
  data: Uint8ClampedArray | Uint8Array
}

/** Lossless rotation (clockwise) and mirroring of RGBA pixels. */
export function orientPixels(src: Pixels, op: Orient): Pixels {
  const { width: w, height: h, data } = src
  if (data.length !== w * h * 4) throw new RangeError('Pixel data does not match the size.')
  const swap = op === 'rotate90' || op === 'rotate270'
  const ow = swap ? h : w
  const oh = swap ? w : h
  const out = new Uint8ClampedArray(ow * oh * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let nx: number
      let ny: number
      switch (op) {
        case 'rotate90': // clockwise: the left column becomes the top row
          nx = h - 1 - y
          ny = x
          break
        case 'rotate180':
          nx = w - 1 - x
          ny = h - 1 - y
          break
        case 'rotate270':
          nx = y
          ny = w - 1 - x
          break
        case 'flipH':
          nx = w - 1 - x
          ny = y
          break
        case 'flipV':
          nx = x
          ny = h - 1 - y
          break
      }
      const s = (y * w + x) * 4
      const d = (ny * ow + nx) * 4
      out[d] = data[s] as number
      out[d + 1] = data[s + 1] as number
      out[d + 2] = data[s + 2] as number
      out[d + 3] = data[s + 3] as number
    }
  return { width: ow, height: oh, data: out }
}

/** Apply several operations in order. */
export const orientAll = (src: Pixels, ops: Orient[]): Pixels =>
  ops.reduce((p, op) => orientPixels(p, op), src)
