export interface PaletteColor {
  hex: string
  rgb: [number, number, number]
  /** Share of the counted pixels, 0 to 1. */
  share: number
  /** WCAG contrast ratios of this colour against white and black text. */
  contrastWhite: number
  contrastBlack: number
}

const hex2 = (n: number) => n.toString(16).padStart(2, '0')
export const toHex = (c: [number, number, number]) => `#${hex2(c[0])}${hex2(c[1])}${hex2(c[2])}`

const lin = (v: number) => {
  const s = v / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}
/** WCAG 2.x relative luminance. */
export const luminance = (c: [number, number, number]) =>
  0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
export const contrast = (a: [number, number, number], b: [number, number, number]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

type Px = [number, number, number]

/**
 * Dominant colours by median cut. Pixels that are mostly transparent are ignored. At most `maxSamples` pixels are
 * used (evenly spaced), which keeps large photos fast and gives the same answer for the same image every time.
 */
export function palette(
  data: ArrayLike<number>,
  count: number,
  maxSamples = 60_000,
): PaletteColor[] {
  if (!Number.isInteger(count) || count < 1 || count > 16)
    throw new RangeError('Choose 1 to 16 colours.')
  const total = Math.floor(data.length / 4)
  const step = Math.max(1, Math.ceil(total / maxSamples))
  const px: Px[] = []
  for (let i = 0; i < total; i += step) {
    const o = i * 4
    if ((data[o + 3] as number) >= 128)
      px.push([data[o] as number, data[o + 1] as number, data[o + 2] as number])
  }
  if (px.length === 0) return []
  const boxes: Px[][] = [px]
  const range = (b: Px[]) => {
    const lo = [255, 255, 255]
    const hi = [0, 0, 0]
    for (const p of b)
      for (let k = 0; k < 3; k++) {
        if ((p[k] as number) < (lo[k] as number)) lo[k] = p[k] as number
        if ((p[k] as number) > (hi[k] as number)) hi[k] = p[k] as number
      }
    const r = [0, 1, 2].map((k) => (hi[k] as number) - (lo[k] as number))
    const ch = r.indexOf(Math.max(...r))
    return { ch, spread: r[ch] as number }
  }
  while (boxes.length < count) {
    let pick = -1
    let best = -1
    boxes.forEach((b, i) => {
      if (b.length < 2) return
      const { spread } = range(b)
      if (spread === 0) return // a box of one colour cannot be split further
      if (b.length > best) {
        best = b.length
        pick = i
      }
    })
    if (pick < 0) break
    const b = boxes[pick] as Px[]
    const { ch } = range(b)
    b.sort(
      (p, q) => (p[ch] as number) - (q[ch] as number) || p[0] - q[0] || p[1] - q[1] || p[2] - q[2],
    )
    const mid = b.length >> 1
    boxes.splice(pick, 1, b.slice(0, mid), b.slice(mid))
  }
  // Median cut gives the starting colours; a few rounds of nearest-colour assignment then move them to the real
  // clusters, which median cut alone gets wrong when areas have unequal sizes.
  let cent: Px[] = boxes.map((b) => {
    const s = [0, 0, 0]
    for (const p of b) for (let k = 0; k < 3; k++) s[k] = (s[k] as number) + (p[k] as number)
    return s.map((v) => (v as number) / b.length) as Px
  })
  let size: number[] = []
  for (let round = 0; round < 12; round++) {
    const sum = cent.map(() => [0, 0, 0])
    size = cent.map(() => 0)
    for (const p of px) {
      let bi = 0
      let bd = Infinity
      for (let c = 0; c < cent.length; c++) {
        const q = cent[c] as Px
        const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2
        if (d < bd) {
          bd = d
          bi = c
        }
      }
      const a = sum[bi] as number[]
      a[0] = (a[0] as number) + p[0]
      a[1] = (a[1] as number) + p[1]
      a[2] = (a[2] as number) + p[2]
      size[bi] = (size[bi] as number) + 1
    }
    const next = cent.map((c, i) =>
      (size[i] as number) > 0
        ? ((sum[i] as number[]).map((v) => v / (size[i] as number)) as Px)
        : c,
    )
    const moved = next.some((c, i) =>
      c.some((v, k) => Math.abs(v - ((cent[i] as Px)[k] as number)) > 0.01),
    )
    cent = next
    if (!moved) break
  }
  const out: PaletteColor[] = cent
    .map((c, i) => ({ c, n: size[i] as number }))
    .filter((x) => x.n > 0)
    .map(({ c, n }) => {
      const rgb = c.map((v) => Math.round(v)) as Px
      return {
        hex: toHex(rgb),
        rgb,
        share: n / px.length,
        contrastWhite: contrast(rgb, [255, 255, 255]),
        contrastBlack: contrast(rgb, [0, 0, 0]),
      }
    })
  return out.sort((a, b) => b.share - a.share || (a.hex < b.hex ? -1 : 1))
}
