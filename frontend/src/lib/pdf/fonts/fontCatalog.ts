/**
 * Noto Sans (SIL OFL-1.1) files served from our own origin at /fonts/noto-sans/ (copied from @fontsource/noto-sans by
 * scripts/copy-fonts.mjs, hashes in scripts/font-manifest.json). The unicode ranges are the ones published for each
 * subset file; the glyph tables of the loaded fonts remain the final authority (see FontService).
 * Scope in v1: Latin, Latin Extended, Cyrillic (+ext), Greek (+ext), Vietnamese. No CJK, no complex scripts.
 */
export type Subset =
  'latin' | 'latin-ext' | 'vietnamese' | 'cyrillic' | 'cyrillic-ext' | 'greek' | 'greek-ext'

export interface Style {
  bold: boolean
  italic: boolean
}

type Range = readonly [number, number]

const r = (a: number, b = a): Range => [a, b]

export const SUBSET_RANGES: Record<Subset, readonly Range[]> = {
  latin: [
    r(0x0000, 0x00ff),
    r(0x0131),
    r(0x0152, 0x0153),
    r(0x02bb, 0x02bc),
    r(0x02c6),
    r(0x02da),
    r(0x02dc),
    r(0x0304),
    r(0x0308),
    r(0x0329),
    r(0x2000, 0x206f),
    r(0x20ac),
    r(0x2122),
    r(0x2191),
    r(0x2193),
    r(0x2212),
    r(0x2215),
    r(0xfeff),
    r(0xfffd),
  ],
  'latin-ext': [
    r(0x0100, 0x02ba),
    r(0x02bd, 0x02c5),
    r(0x02c7, 0x02cc),
    r(0x02ce, 0x02d7),
    r(0x02dd, 0x02ff),
    r(0x0304),
    r(0x0308),
    r(0x0329),
    r(0x1d00, 0x1dbf),
    r(0x1e00, 0x1e9f),
    r(0x1ef2, 0x1eff),
    r(0x2020),
    r(0x20a0, 0x20ab),
    r(0x20ad, 0x20c0),
    r(0x2113),
    r(0x2c60, 0x2c7f),
    r(0xa720, 0xa7ff),
  ],
  vietnamese: [
    r(0x0102, 0x0103),
    r(0x0110, 0x0111),
    r(0x0128, 0x0129),
    r(0x0168, 0x0169),
    r(0x01a0, 0x01a1),
    r(0x01af, 0x01b0),
    r(0x0300, 0x0301),
    r(0x0303, 0x0304),
    r(0x0308, 0x0309),
    r(0x0323),
    r(0x0329),
    r(0x1ea0, 0x1ef9),
    r(0x20ab),
  ],
  cyrillic: [r(0x0301), r(0x0400, 0x045f), r(0x0490, 0x0491), r(0x04b0, 0x04b1), r(0x2116)],
  'cyrillic-ext': [
    r(0x0460, 0x052f),
    r(0x1c80, 0x1c8a),
    r(0x20b4),
    r(0x2de0, 0x2dff),
    r(0xa640, 0xa69f),
    r(0xfe2e, 0xfe2f),
  ],
  greek: [
    r(0x0370, 0x0377),
    r(0x037a, 0x037f),
    r(0x0384, 0x038a),
    r(0x038c),
    r(0x038e, 0x03a1),
    r(0x03a3, 0x03ff),
  ],
  'greek-ext': [r(0x1f00, 0x1fff)],
}

/** Order of preference when more than one subset claims a code point (smallest, most common first). */
export const SUBSET_ORDER: readonly Subset[] = [
  'latin',
  'latin-ext',
  'vietnamese',
  'cyrillic',
  'cyrillic-ext',
  'greek',
  'greek-ext',
]

export function inSubset(cp: number, s: Subset): boolean {
  for (const [a, b] of SUBSET_RANGES[s]) if (cp >= a && cp <= b) return true
  return false
}

/** Subset to use for a code point, preferring `current` so that runs stay long. Null: no shipped subset claims it. */
export function subsetFor(cp: number, current?: Subset | null): Subset | null {
  if (current && inSubset(cp, current)) return current
  for (const s of SUBSET_ORDER) if (inSubset(cp, s)) return s
  return null
}

export const fontFile = (s: Subset, st: Style) =>
  `noto-sans-${s}-${st.bold ? 700 : 400}-${st.italic ? 'italic' : 'normal'}.woff`

export const FONT_BASE = 'fonts/noto-sans/'
