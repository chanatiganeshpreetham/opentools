/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into number arrays and DOM refs checked just above; `noUncheckedIndexedAccess` makes `!` the least noisy form in this numeric code */
import type { Run, Unsupported } from '../fonts/coverage'
import { FontService, METRICS, lineBreakSplit, type FontSpec } from '../fonts/fontService'

/** One laid-out line: runs to draw, width and the x offset inside the box. */
export interface LaidPart {
  text: string
  subset: Run['subset']
  /** x from the left edge of the box (alignment included). */
  x: number
}
export interface LaidLine {
  runs: Run[]
  parts: LaidPart[]
  width: number
  x: number
  /** Baseline y from the top of the box. */
  baseline: number
  text: string
}
export interface Layout {
  lines: LaidLine[]
  width: number
  height: number
  unsupported: Unsupported[]
}

export interface TextStyle {
  font: FontSpec
  size: number
  align: 'left' | 'center' | 'right'
  lineHeight: number
}

interface Piece {
  ch: string
  subset: Run['subset']
}

/** Prepare every hard line (loads fonts). Must be awaited before `layoutText`. */
export async function prepareText(svc: FontService, font: FontSpec, text: string) {
  const hard: { runs: Run[]; unsupported: Unsupported[] }[] = []
  for (const line of lineBreakSplit(text)) hard.push(await svc.prepare(font, line))
  return hard
}
export type Prepared = Awaited<ReturnType<typeof prepareText>>

function toPieces(runs: Run[]): Piece[] {
  const out: Piece[] = []
  for (const r of runs) for (const ch of r.text) out.push({ ch, subset: r.subset })
  return out
}
function toRuns(p: Piece[]): Run[] {
  const runs: Run[] = []
  for (const x of p) {
    const last = runs[runs.length - 1]
    if (last && last.subset === x.subset) last.text += x.ch
    else runs.push({ text: x.ch, subset: x.subset })
  }
  return runs
}

/**
 * Greedy wrapping at spaces; a word wider than the box is broken between characters. `boxWidth` null means no wrapping.
 * Pure given the font service (sync): preview and export call this same function.
 */
export function layoutText(
  svc: FontService,
  prepared: Prepared,
  st: TextStyle,
  boxWidth: number | null,
): Layout {
  const wd = (p: Piece[]) => (p.length ? svc.measureRuns(st.font, toRuns(p), st.size) : 0)
  const unsupported = prepared.flatMap((h) => h.unsupported)
  const rawLines: Piece[][] = []
  for (const h of prepared) {
    const pieces = toPieces(h.runs)
    if (boxWidth === null) {
      rawLines.push(pieces)
      continue
    }
    // tokens: words and single spaces
    const tokens: Piece[][] = []
    let cur: Piece[] = []
    for (const p of pieces) {
      if (p.ch === ' ') {
        if (cur.length) tokens.push(cur)
        tokens.push([p])
        cur = []
      } else cur.push(p)
    }
    if (cur.length) tokens.push(cur)
    let line: Piece[] = []
    const flush = () => {
      while (line.length && line[line.length - 1]!.ch === ' ') line.pop()
      rawLines.push(line)
      line = []
    }
    for (const tok of tokens) {
      const isSpace = tok.length === 1 && tok[0]!.ch === ' '
      if (isSpace) {
        if (line.length) line.push(tok[0]!)
        continue
      }
      if (wd([...line, ...tok]) <= boxWidth || (line.length === 0 && wd(tok) <= boxWidth)) {
        line.push(...tok)
        continue
      }
      if (line.length) flush()
      if (wd(tok) <= boxWidth) line.push(...tok)
      else {
        // break a long word between characters (at least one character per line)
        let chunk: Piece[] = []
        for (const p of tok) {
          if (chunk.length && wd([...chunk, p]) > boxWidth) {
            line = chunk
            flush()
            chunk = []
          }
          chunk.push(p)
        }
        line = chunk
      }
    }
    flush()
  }
  if (rawLines.length === 0) rawLines.push([])
  const widths = rawLines.map(wd)
  const width = boxWidth ?? Math.max(0, ...widths)
  const step = st.size * st.lineHeight
  const m = METRICS[st.font.family]
  const half = (step - (m.ascent + m.descent) * st.size) / 2
  const lines: LaidLine[] = rawLines.map((p, i) => {
    const runs = toRuns(p)
    const x0 =
      st.align === 'left'
        ? 0
        : st.align === 'center'
          ? (width - widths[i]!) / 2
          : width - widths[i]!
    let x = x0
    const parts = runs.map((r) => {
      const part = { text: r.text, subset: r.subset, x }
      x += svc.measureRuns(st.font, [r], st.size)
      return part
    })
    return {
      runs,
      parts,
      width: widths[i]!,
      x: x0,
      baseline: i * step + half + m.ascent * st.size,
      text: p.map((q) => q.ch).join(''),
    }
  })
  return { lines, width, height: rawLines.length * step, unsupported }
}
