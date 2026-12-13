/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into arrays guarded by the surrounding loop; `noUncheckedIndexedAccess` makes `!` the least noisy form */
import type { FontSpec } from '../../fonts/fontService'

export type Category = 'sans' | 'serif' | 'mono'

export interface FontHints {
  bold?: boolean
  italic?: boolean
  black?: boolean
  mono?: boolean
  serif?: boolean
}

export interface ParsedFont {
  /** Name as read from the PDF, shown read-only to the user (subset prefix removed). */
  clean: string
  category: Category
  bold: boolean
  italic: boolean
  /** True when the PDF gave no usable name (internal ids such as g_d0_f1). */
  unknown: boolean
}

const SUBSET = /^[A-Z]{6}\+/
const INTERNAL = /^(g_d\d+_f\d+|f\d+|font\d*|[a-z]_\d+)$/i

const BOLD = /(bold|black|heavy|demi|ultra|extrabd|^bd|bdit|bd$)/
const LIGHT = /(light|thin|hairline|extralight|ultralight)/
const ITALIC =
  /(italic|oblique|ital|slanted|kursiv|obl|^it(?:mt)?$|(?:bold|light|regular|semibold|medium)it(?:mt)?$)/

const MONO =
  /(courier|mono|consolas|menlo|monaco|lucidaconsole|typewriter|inconsolata|fixed|terminal|cousine|firacode|sourcecode|andalemono|ocr|dejavusansmono)/
const SANS =
  /(sans|gothic|helvetica|arial|calibri|verdana|tahoma|segoe|roboto|opensans|lato|futura|frutiger|univers|myriad|trebuchet|geneva|avenir|montserrat|inter|ubuntu|dejavusans|liberationsans|nimbussans|cousine|swiss|aptos|corbel|candara|lucidagrande|franklin)/
const SERIF =
  /(serif|times|georgia|garamond|palatino|bookman|minion|cambria|century|baskerville|didot|caslon|roman|bookantiqua|constantia|charter|merriweather|playfair|lora|cmr|cmbx|cmti|cmsl|cmss|liberationserif|nimbusrom|utopia|sabon|bembo|rockwell|schoolbook|elephant)/

/** Parse a PDF BaseFont / pdf.js font name into what we can map: category, bold, italic. Never claims the font is available. */
export function parseFontName(raw: string, hints: FontHints = {}): ParsedFont {
  const original = (raw ?? '').trim().replace(/^\//, '')
  const clean = original.replace(SUBSET, '')
  const unknown = clean === '' || INTERNAL.test(clean)
  const lower = clean.toLowerCase().replace(/\s+/g, '')
  // the style part is what follows the family: "Arial-BoldMT" -> "boldmt", "Arial,Bold", "Verdana Bold"
  const m = /^[^-,_ ]+[-,_ ](.+)$/.exec(clean)
  const style = (m ? m[1]! : '').toLowerCase().replace(/\s+/g, '')
  const tail = lower.replace(/(mt|ps|psmt|std|pro)$/, '')
  const light = LIGHT.test(style) && !/(semibold|demibold)/.test(style)
  const nameBold =
    !unknown &&
    !light &&
    (BOLD.test(style) ||
      /^cm(bx|ssbx|bxti|b)\d/.test(lower) ||
      /(bold|bolditalic|boldoblique)$/.test(tail) ||
      /(black|heavy)$/.test(tail))
  const nameItalic =
    !unknown &&
    (ITALIC.test(style) || /^cm(ti|bxti|sl|ssi)\d/.test(lower) || /(italic|oblique)$/.test(tail))
  const bold = nameBold || (!light && !!(hints.bold || hints.black))
  const italic = nameItalic || !!hints.italic
  let category: Category
  if (!unknown && MONO.test(lower)) category = 'mono'
  else if (!unknown && SANS.test(lower)) category = 'sans'
  else if (!unknown && SERIF.test(lower)) category = 'serif'
  else if (hints.mono) category = 'mono'
  else if (hints.serif) category = 'serif'
  else category = 'sans'
  return { clean, category, bold, italic, unknown }
}

/** What we can embed: Noto Sans for sans (four styles), built-in Times for serif, built-in Courier for mono. */
export function toFontSpec(p: Pick<ParsedFont, 'category' | 'bold' | 'italic'>): FontSpec {
  const family = p.category === 'serif' ? 'times' : p.category === 'mono' ? 'courier' : 'noto'
  return { family, bold: p.bold, italic: p.italic }
}

export function closestLabel(spec: FontSpec): string {
  const fam = { noto: 'Noto Sans', times: 'Times', courier: 'Courier', helvetica: 'Helvetica' }[
    spec.family
  ]
  const st =
    spec.bold && spec.italic
      ? 'bold italic'
      : spec.bold
        ? 'bold'
        : spec.italic
          ? 'italic'
          : 'regular'
  return `${fam} ${st}`
}

/** "12" not "12.0"; one decimal otherwise. */
export function fmtSize(n: number): string {
  const r = Math.round(n * 10) / 10
  return Number.isInteger(r) ? String(r) : r.toFixed(1)
}

export function describePicked(p: {
  original: string
  size: number
  bold: boolean
  italic: boolean
  color: string
}): string {
  const st = [p.bold ? 'bold' : '', p.italic ? 'italic' : ''].filter(Boolean).join(' ')
  return `Picked: ${p.original || 'unnamed font'}, ${fmtSize(p.size)} pt${st ? `, ${st}` : ''}, colour ${p.color}`
}
