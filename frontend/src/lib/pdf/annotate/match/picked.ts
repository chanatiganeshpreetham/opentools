import type { FontSpec } from '../../fonts/fontService'
import type { ColourEstimate } from './colour'
import { closestLabel, describePicked, toFontSpec } from './fontName'
import type { TextRun } from './textRuns'

/** What the Match style tool hands to the editor. `original` is information only: we never claim the same font. */
export interface PickedStyle {
  original: string
  font: FontSpec
  size: number
  color: string
  /** Colour comes from rendered pixels, never from the PDF's own colour operators. */
  estimated: boolean
  /** Why the colour is only a guess, when it is one. */
  colourNote: string | null
  source: 'text' | 'pixel'
}

export const clampSize = (n: number) => Math.min(300, Math.max(4, Math.round(n * 10) / 10))

export function pickedFromRun(run: TextRun, est: ColourEstimate): PickedStyle {
  return {
    original: run.fontName,
    font: toFontSpec(run.parsed),
    size: clampSize(run.size),
    color: est.hex,
    estimated: true,
    colourNote: est.confident
      ? null
      : 'The colour could not be read from the page, so black was used. Change it in the properties.',
    source: 'text',
  }
}

export function pickedFromPixel(hex: string): PickedStyle {
  return {
    original: '',
    font: { family: 'noto', bold: false, italic: false },
    size: 14,
    color: hex,
    estimated: true,
    colourNote: null,
    source: 'pixel',
  }
}

export const announcePicked = (p: PickedStyle): string =>
  p.source === 'pixel'
    ? `Picked colour ${p.color} from the page.`
    : `${describePicked({ original: p.original, size: p.size, bold: p.font.bold, italic: p.font.italic, color: p.color })}. Closest match: ${closestLabel(p.font)}.${p.colourNote ? ` ${p.colourNote}` : ' Colour is estimated from the rendered page.'}`
