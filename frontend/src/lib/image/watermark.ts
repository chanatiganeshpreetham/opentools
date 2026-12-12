export interface Rgba {
  width: number
  height: number
  data: Uint8ClampedArray | Uint8Array
}
export type Anchor = 'tl' | 'tc' | 'tr' | 'ml' | 'mc' | 'mr' | 'bl' | 'bc' | 'br'
export const ANCHORS: Anchor[] = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br']

/** Top-left corner of an overlay of size w x h inside an image of size W x H. Centres round down. */
export function place(
  W: number,
  H: number,
  w: number,
  h: number,
  anchor: Anchor,
  margin: number,
): { x: number; y: number } {
  const col = anchor[1] as 'l' | 'c' | 'r'
  const row = anchor[0] as 't' | 'm' | 'b'
  const x = col === 'l' ? margin : col === 'r' ? W - w - margin : Math.floor((W - w) / 2)
  const y = row === 't' ? margin : row === 'b' ? H - h - margin : Math.floor((H - h) / 2)
  return { x, y }
}

const SCALE = 25500 // 255 alpha levels x 100 opacity percent
/**
 * Composite `overlay` onto a copy of `base` at (x, y) with an extra opacity of 1-100 percent, using straight-alpha
 * "source over" in exact integer arithmetic and rounding halves up. Parts of the overlay outside the base are cut off.
 * Pixels not covered by the overlay are copied unchanged.
 */
export function blend(
  base: Rgba,
  overlay: Rgba,
  x: number,
  y: number,
  opacityPct: number,
): Uint8ClampedArray {
  if (!Number.isInteger(opacityPct) || opacityPct < 1 || opacityPct > 100)
    throw new RangeError('Opacity must be a whole number from 1 to 100.')
  const out = new Uint8ClampedArray(base.data)
  for (let oy = 0; oy < overlay.height; oy++) {
    const by = y + oy
    if (by < 0 || by >= base.height) continue
    for (let ox = 0; ox < overlay.width; ox++) {
      const bx = x + ox
      if (bx < 0 || bx >= base.width) continue
      const o = (oy * overlay.width + ox) * 4
      const p = (by * base.width + bx) * 4
      const A = (overlay.data[o + 3] as number) * opacityPct
      if (A === 0) continue
      const b = base.data[p + 3] as number
      const N = 255 * A + b * (SCALE - A)
      out[p + 3] = Math.floor((2 * N + SCALE) / (2 * SCALE))
      for (let k = 0; k < 3; k++) {
        const num =
          (overlay.data[o + k] as number) * A * 255 + (base.data[p + k] as number) * b * (SCALE - A)
        out[p + k] = N === 0 ? 0 : Math.floor((2 * num + N) / (2 * N))
      }
    }
  }
  return out
}

/** A tiled copy of the overlay across the whole image (for repeated marks), spaced by `gap` pixels. */
export function tile(
  base: Rgba,
  overlay: Rgba,
  gap: number,
  opacityPct: number,
): Uint8ClampedArray {
  let cur: Rgba = { width: base.width, height: base.height, data: new Uint8ClampedArray(base.data) }
  for (let y = 0; y < base.height; y += overlay.height + gap)
    for (let x = 0; x < base.width; x += overlay.width + gap)
      cur = { ...cur, data: blend(cur, overlay, x, y, opacityPct) }
  return cur.data as Uint8ClampedArray
}
