/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into number arrays and DOM refs checked just above; `noUncheckedIndexedAccess` makes `!` the least noisy form in this numeric code */
import {
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRef,
  type PDFWidgetAnnotation,
} from '@cantoo/pdf-lib'
import type { FontService, FontSpec } from '../fonts/fontService'
import { METRICS, lineBreakSplit } from '../fonts/fontService'
import { layoutText, prepareText } from '../annotate/textLayout'
import { n, nums } from '../annotate/pdfOps'

export interface TextApParams {
  value: string
  size: number
  alignment: number
  multiline: boolean
  comb: boolean
  maxLen?: number
  /** Fill colour operators from the field's /DA, e.g. "0 g". */
  colorOps: string
  width: number
  height: number
}

const FONT: FontSpec = { family: 'noto', bold: false, italic: false }

/** "0 g", "0.2 0.4 0.6 rg" or "0 0 0 1 k" out of a default appearance string; black when absent. */
export function colorOpsFromDA(da: string | undefined): string {
  const m = /((?:-?[\d.]+\s+){1,4})(g|rg|k)\b/.exec(da ?? '')
  return m ? `${m[1]!.trim()} ${m[2]}` : '0 g'
}

/**
 * Builds the appearance stream of a text-like field with our own layout, so values that need Noto Sans (several
 * scripts, digits next to Cyrillic, ...) are drawn with real embedded glyphs. Same engine as the Edit PDF text boxes.
 * Throws when a character cannot be written.
 */
export async function buildTextAppearance(
  doc: PDFDocument,
  fonts: FontService,
  p: TextApParams,
): Promise<PDFRef> {
  const pad = 2
  const innerW = Math.max(1, p.width - 2 * pad)
  const m = METRICS.noto
  const lines = p.multiline ? lineBreakSplit(p.value) : [lineBreakSplit(p.value).join(' ')]
  let size = p.size
  const text = lines.join('\n')
  const prepared = await prepareText(fonts, FONT, text)
  if (prepared.some((h) => h.unsupported.length)) throw new Error('unsupported character')
  const style = (sz: number) => ({
    font: FONT,
    size: sz,
    align:
      p.alignment === 1
        ? ('center' as const)
        : p.alignment === 2
          ? ('right' as const)
          : ('left' as const),
    lineHeight: 1.25,
  })
  if (size <= 0) size = p.multiline ? 12 : Math.min(12, Math.max(4, p.height * 0.65))
  let lay = layoutText(fonts, prepared, style(size), p.multiline ? innerW : null)
  if (!p.multiline && !p.comb && lay.width > innerW) {
    size = Math.max(4, (size * innerW) / lay.width) // auto size shrinks single lines to fit
    lay = layoutText(fonts, prepared, style(size), null)
  }
  const used = new Map<string, string>()
  const res = doc.context.obj({})
  const fontDict = doc.context.obj({})
  let ops = `/Tx BMC\nq\n${nums(pad / 2, pad / 2, p.width - pad, p.height - pad)} re W n\n${p.colorOps}\n`
  const put = async (
    runText: string,
    subset: Parameters<FontService['embedFor']>[2],
    x: number,
    y: number,
  ) => {
    const f = await fonts.embedFor(doc, FONT, subset)
    let nm = used.get(String(subset))
    if (!nm) {
      nm = `F${used.size + 1}`
      used.set(String(subset), nm)
      fontDict.set(PDFName.of(nm), f.ref)
    }
    ops += `BT\n/${nm} ${n(size)} Tf\n${nums(1, 0, 0, 1, x, y)} Tm\n${f.encodeText(runText).toString()} Tj\nET\n`
  }
  if (p.comb && p.maxLen) {
    const cell = p.width / p.maxLen
    const base = (p.height - (m.ascent + m.descent) * size) / 2 + m.descent * size
    let i = 0
    for (const h of prepared[0]!.runs) {
      for (const ch of h.text) {
        if (i >= p.maxLen) break
        const w = fonts.measureRuns(FONT, [{ text: ch, subset: h.subset }], size)
        await put(ch, h.subset, i * cell + (cell - w) / 2, base)
        i++
      }
    }
  } else if (p.multiline) {
    for (const line of lay.lines) {
      let x = pad + line.x
      const y = p.height - pad - line.baseline
      for (const run of line.runs) {
        await put(run.text, run.subset, x, y)
        x += fonts.measureRuns(FONT, [run], size)
      }
    }
  } else {
    const line = lay.lines[0]!
    const y = (p.height - (m.ascent + m.descent) * size) / 2 + m.descent * size
    let x =
      p.alignment === 1
        ? (p.width - line.width) / 2
        : p.alignment === 2
          ? p.width - pad - line.width
          : pad
    for (const run of line.runs) {
      await put(run.text, run.subset, x, y)
      x += fonts.measureRuns(FONT, [run], size)
    }
  }
  ops += 'Q\nEMC\n'
  res.set(PDFName.of('Font'), fontDict)
  const stream = doc.context.flateStream(ops, {
    Type: 'XObject',
    Subtype: 'Form',
    BBox: [0, 0, p.width, p.height],
    Resources: res,
  })
  return doc.context.register(stream)
}

export function setNormalAp(w: PDFWidgetAnnotation, ref: PDFRef) {
  w.setNormalAppearance(ref)
}

export const hexText = (s: string) => PDFHexString.fromText(s)
