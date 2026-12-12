/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into number arrays and DOM refs checked just above; `noUncheckedIndexedAccess` makes `!` the least noisy form in this numeric code */
/**
 * Freehand smoothing shared by the preview (SVG path) and the export (PDF path operators), so both draw the same curve.
 */
export type Seg =
  | ['M', number, number]
  | ['L', number, number]
  | ['C', number, number, number, number, number, number]

/** Drops points closer than `minDist` to the previous kept one (keeps the last point). */
export function simplify(points: number[], minDist: number): number[] {
  if (points.length <= 4) return points.slice()
  const out = [points[0]!, points[1]!]
  for (let i = 2; i < points.length - 2; i += 2) {
    if (
      Math.hypot(points[i]! - out[out.length - 2]!, points[i + 1]! - out[out.length - 1]!) >=
      minDist
    )
      out.push(points[i]!, points[i + 1]!)
  }
  out.push(points[points.length - 2]!, points[points.length - 1]!)
  return out
}

/** Quadratic midpoint smoothing converted to cubic segments. A single point becomes a dot (zero-length line). */
export function smoothPath(points: number[], sx = 1, sy = 1): Seg[] {
  const n = points.length / 2
  if (n === 0) return []
  const p = (i: number): [number, number] => [points[2 * i]! * sx, points[2 * i + 1]! * sy]
  const segs: Seg[] = [['M', ...p(0)]]
  if (n === 1) {
    segs.push(['L', p(0)[0] + 0.01, p(0)[1]])
    return segs
  }
  if (n === 2) {
    segs.push(['L', ...p(1)])
    return segs
  }
  let [cx, cy] = p(0)
  for (let i = 1; i < n - 1; i++) {
    const [x1, y1] = p(i)
    const [x2, y2] = p(i + 1)
    const mx = (x1 + x2) / 2
    const my = (y1 + y2) / 2
    // quadratic (cx,cy) -> (mx,my) with control (x1,y1), as a cubic
    segs.push([
      'C',
      cx + (2 / 3) * (x1 - cx),
      cy + (2 / 3) * (y1 - cy),
      mx + (2 / 3) * (x1 - mx),
      my + (2 / 3) * (y1 - my),
      mx,
      my,
    ])
    cx = mx
    cy = my
  }
  const [lx, ly] = p(n - 1)
  segs.push(['L', lx, ly])
  return segs
}

export function toSvgPath(segs: Seg[]): string {
  return segs
    .map((s) => s.map((v) => (typeof v === 'number' ? +v.toFixed(2) : v)).join(' '))
    .join(' ')
}
