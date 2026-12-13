/** Options and limits; no font or PDF imports, so the tool page can load without them. */
export type PageSizeId = 'a4' | 'letter'
export type MarginId = 'narrow' | 'normal' | 'wide'
export interface MdOptions {
  page: PageSizeId
  margin: MarginId
  /** Body text size in points. */
  fontSize: number
}
export const DEFAULT_MD_OPTIONS: MdOptions = { page: 'a4', margin: 'normal', fontSize: 11 }
export const PAGE_SIZES: Record<PageSizeId, { w: number; h: number; label: string }> = {
  a4: { w: 595.28, h: 841.89, label: 'A4' },
  letter: { w: 612, h: 792, label: 'US Letter' },
}
export const MARGINS: Record<MarginId, { mm: number; label: string }> = {
  narrow: { mm: 15, label: 'Narrow (15 mm)' },
  normal: { mm: 20, label: 'Normal (20 mm)' },
  wide: { mm: 25, label: 'Wide (25 mm)' },
}
export const MIN_FONT = 8
export const MAX_FONT = 18
export const MAX_PAGES = 1000
