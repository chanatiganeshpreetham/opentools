/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into number arrays and DOM refs checked just above; `noUncheckedIndexedAccess` makes `!` the least noisy form in this numeric code */
import { subsetFor, type Subset } from './fontCatalog'

export interface Run {
  text: string
  /** Noto subset for the run, or null when the run uses a built-in (WinAnsi) font. */
  subset: Subset | null
}

export interface Unsupported {
  /** Index in the NFC-normalised text (UTF-16 units). */
  index: number
  cp: number
  char: string
}

/** Characters we never lay out: C0/C1 controls (newline handled by the caller), lone surrogates, non-characters. */
export function isControl(cp: number): boolean {
  return (
    cp < 0x20 ||
    (cp >= 0x7f && cp <= 0x9f) ||
    (cp >= 0xd800 && cp <= 0xdfff) ||
    cp === 0xfffe ||
    cp === 0xffff
  )
}

/** U+XXXX label for messages. */
export const cpLabel = (cp: number) => `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`

/** NFC normalisation and tab to space; the same function is used for preview and export. */
export function normalizeText(t: string): string {
  return t.normalize('NFC').replace(/\t/g, ' ')
}

/**
 * Splits one line (no line breaks) into runs per Noto subset and lists the characters no shipped subset covers.
 * Unsupported characters are not put in a run: the caller must refuse them (never write .notdef).
 */
export function splitRuns(line: string): { runs: Run[]; unsupported: Unsupported[] } {
  const runs: Run[] = []
  const unsupported: Unsupported[] = []
  let cur = null as Run | null
  let i = 0
  for (const ch of line) {
    const cp = ch.codePointAt(0)!
    const s: Subset | null = isControl(cp) ? null : subsetFor(cp, cur?.subset ?? null)
    if (!s) {
      unsupported.push({ index: i, cp, char: ch })
      cur = null
    } else if (cur && cur.subset === s) cur.text += ch
    else {
      cur = { text: ch, subset: s }
      runs.push(cur)
    }
    i += ch.length
  }
  return { runs, unsupported }
}

/** Plain-language message for a refused character. */
export function unsupportedMessage(u: Unsupported[], where: string): string {
  const first = u[0]!
  const shown = first.cp < 0x20 || (first.cp >= 0x7f && first.cp <= 0x9f) ? '' : ` "${first.char}"`
  const more = u.length > 1 ? ` and ${u.length - 1} more` : ''
  return `${where}: the character${shown} (${cpLabel(first.cp)})${more} cannot be written with the fonts this tool includes (Latin, Cyrillic, Greek and Vietnamese). Replace it. Chinese, Japanese, Korean, Arabic, Hebrew and Indian scripts are not supported yet.`
}
