import { FONT_BASE, SUBSET_RANGES, type Subset } from './fontCatalog'
import { FontService } from './fontService'

/** Fetches a Noto file from our own origin (the CSP only allows 'self'). */
export async function fetchFont(file: string): Promise<Uint8Array> {
  const res = await fetch(`${import.meta.env.BASE_URL}${FONT_BASE}${file}`)
  if (!res.ok)
    throw new Error('A font file could not be loaded. Check your connection and try again.')
  return new Uint8Array(await res.arrayBuffer())
}

let shared: FontService | null = null
/** One service per page session: fonts and fontkit are fetched once. */
export function getFontService(): FontService {
  shared ??= new FontService({ load: fetchFont })
  return shared
}

const registered = new Set<string>()

/**
 * Registers the Noto file for one style and subset with the browser (FontFace from our own bytes, no CSS file and no
 * third party), so the on-screen preview uses the same glyphs as the PDF.
 */
export async function registerFace(
  svc: FontService,
  style: { bold: boolean; italic: boolean },
  subset: Subset,
): Promise<void> {
  const file = `noto-sans-${subset}-${style.bold ? 700 : 400}-${style.italic ? 'italic' : 'normal'}.woff`
  if (registered.has(file) || typeof FontFace === 'undefined') return
  registered.add(file)
  const bytes = await svc.fileBytesFor(file)
  const range = SUBSET_RANGES[subset]
    .map(([a, b]) => (a === b ? `U+${a.toString(16)}` : `U+${a.toString(16)}-${b.toString(16)}`))
    .join(',')
  const face = new FontFace('Noto Sans OT', bytes.slice().buffer, {
    weight: style.bold ? '700' : '400',
    style: style.italic ? 'italic' : 'normal',
    unicodeRange: range,
  })
  await face.load()
  document.fonts.add(face)
}
