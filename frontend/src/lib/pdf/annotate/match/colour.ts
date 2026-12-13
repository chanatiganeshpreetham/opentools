/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into arrays guarded by the surrounding loop; `noUncheckedIndexedAccess` makes `!` the least noisy form */
export interface ColourEstimate {
  hex: string
  /** Number of "core" pixels the estimate is based on. */
  core: number
  /** False when no text-like pixels were found; hex is then black and the UI must say so. */
  confident: boolean
}

const hex2 = (n: number) =>
  Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0')
export const toHex = (r: number, g: number, b: number) => `#${hex2(r)}${hex2(g)}${hex2(b)}`

/** Mode of 5-bit-per-channel bins over the given pixel indexes, returned as the mean of that bin's pixels. */
function modeColour(data: Uint8ClampedArray, idx: number[]): [number, number, number, number] {
  const bins = new Map<number, [number, number, number, number]>()
  for (const i of idx) {
    const r = data[i]!
    const g = data[i + 1]!
    const b = data[i + 2]!
    const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
    const e = bins.get(k)
    if (e) {
      e[0] += r
      e[1] += g
      e[2] += b
      e[3]++
    } else bins.set(k, [r, g, b, 1])
  }
  let best: [number, number, number, number] = [0, 0, 0, 0]
  for (const e of bins.values()) if (e[3] > best[3]) best = e
  return [best[0] / best[3] || 0, best[1] / best[3] || 0, best[2] / best[3] || 0, best[3]]
}

/**
 * Text colour of a rendered region (RGBA, opaque). The background is the mode of the border ring (the caller pads the
 * region so the ring is background). Text pixels are those clearly different from it; antialiased edge pixels are blends,
 * so only the most distant pixels (the stroke cores) are used, and the answer is the mode of those, not the single darkest.
 */
export function estimateColour(data: Uint8ClampedArray, w: number, h: number): ColourEstimate {
  const fail: ColourEstimate = { hex: '#000000', core: 0, confident: false }
  if (w < 1 || h < 1 || data.length < w * h * 4) return fail
  const ring: number[] = []
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || w < 4 || h < 4)
        ring.push((y * w + x) * 4)
  const [br, bg, bb] = modeColour(data, ring)
  let maxD = 0
  const dist = new Uint8Array(w * h)
  for (let p = 0; p < w * h; p++) {
    const i = p * 4
    const d = Math.max(
      Math.abs(data[i]! - br),
      Math.abs(data[i + 1]! - bg),
      Math.abs(data[i + 2]! - bb),
    )
    dist[p] = d
    if (d > maxD) maxD = d
  }
  if (maxD < 48) return fail
  const cut = Math.max(40, maxD * 0.85)
  const core: number[] = []
  for (let p = 0; p < w * h; p++) if (dist[p]! >= cut) core.push(p * 4)
  if (core.length < 2) return fail
  const [r, g, b, n] = modeColour(data, core)
  return { hex: toHex(r, g, b), core: n, confident: n >= 4 }
}

/** Exact colour at the centre of a small region (for scanned pages and flat areas): mean of the middle 3x3 pixels. */
export function centreColour(data: Uint8ClampedArray, w: number, h: number): string {
  const cx = Math.floor(w / 2)
  const cy = Math.floor(h / 2)
  let r = 0
  let g = 0
  let b = 0
  let n = 0
  for (let y = Math.max(0, cy - 1); y <= Math.min(h - 1, cy + 1); y++)
    for (let x = Math.max(0, cx - 1); x <= Math.min(w - 1, cx + 1); x++) {
      const i = (y * w + x) * 4
      r += data[i]!
      g += data[i + 1]!
      b += data[i + 2]!
      n++
    }
  return n ? toHex(r / n, g / n, b / n) : '#000000'
}
