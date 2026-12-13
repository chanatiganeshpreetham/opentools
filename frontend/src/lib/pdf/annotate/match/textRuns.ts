/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into arrays guarded by the surrounding loop; `noUncheckedIndexedAccess` makes `!` the least noisy form */
import { userToDisplay, type PageGeom } from '../../geometry/pageGeometry'
import { parseFontName, type ParsedFont } from './fontName'

/** The few pdf.js page members this module needs (so it can be tested with the Node build of pdf.js). */
export interface PageLike {
  getTextContent(): Promise<{
    items: unknown[]
    styles: Record<string, { ascent?: number; descent?: number; vertical?: boolean }>
  }>
  getOperatorList(): Promise<unknown>
  commonObjs: { get(id: string): unknown }
}

export interface Pt {
  x: number
  y: number
}

export interface TextRun {
  /** Index in reading order within the page. */
  index: number
  /** Text of the run. Only ever rendered as React text, never as HTML. */
  text: string
  /** Font name as read from pdf.js (`fontExtraProperties: true`), subset prefix removed. */
  fontName: string
  parsed: ParsedFont
  /** Font size in display units (points on a UserUnit 1 page), unrounded. */
  size: number
  /** Axis-aligned box of the run on the displayed page, in display units. */
  rect: { x: number; y: number; w: number; h: number }
  /** The four corners of the run (baseline start first), in display units. */
  corners: Pt[]
}

export const MAX_RUNS = 600

interface RawItem {
  str?: unknown
  transform?: unknown
  width?: unknown
  fontName?: unknown
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Reads the text runs of one page with their font, size and position. Capped; no colour (pdf.js text content has none). */
export async function readRuns(page: PageLike, geom: PageGeom, max = MAX_RUNS): Promise<TextRun[]> {
  const tc = await page.getTextContent()
  // Fonts reach `commonObjs` only once the operator list has been read.
  await page.getOperatorList().catch(() => undefined)
  const fonts = new Map<string, { name: string; parsed: ParsedFont }>()
  const fontOf = (id: string) => {
    let f = fonts.get(id)
    if (!f) {
      let o: Record<string, unknown> = {}
      try {
        o = (page.commonObjs.get(id) as Record<string, unknown> | null) ?? {}
      } catch {
        /* not resolved: fall back to flags-free parsing */
      }
      const name = typeof o.name === 'string' ? o.name : ''
      f = {
        name,
        parsed: parseFontName(name, {
          bold: o.bold === true,
          italic: o.italic === true,
          black: o.black === true,
          mono: o.isMonospace === true,
          serif: o.isSerifFont === true,
        }),
      }
      fonts.set(id, f)
    }
    return f
  }
  const out: TextRun[] = []
  for (const raw of tc.items as RawItem[]) {
    if (out.length >= max) break
    const text = typeof raw.str === 'string' ? raw.str : ''
    const t = raw.transform
    if (!text.trim() || !Array.isArray(t) || t.length < 6 || !t.every(num) || !num(raw.width))
      continue
    const fid = typeof raw.fontName === 'string' ? raw.fontName : ''
    const style = tc.styles[fid]
    if (style?.vertical) continue
    const [a, b, c, d, e, f] = t as number[]
    const size = Math.hypot(a!, b!)
    const nLen = Math.hypot(c!, d!)
    if (size < 0.5 || nLen < 0.5) continue
    const asc = style?.ascent && style.ascent > 0 ? style.ascent : 0.8
    const desc = style?.descent !== undefined && style.descent < 0 ? style.descent : -0.2
    const ux = a! / size
    const uy = b! / size
    const nx = c! / nLen
    const ny = d! / nLen
    const w = raw.width
    const corner = (along: number, up: number) =>
      userToDisplay(geom, e! + ux * along + nx * up, f! + uy * along + ny * up)
    const corners = [
      corner(0, desc * size),
      corner(w, desc * size),
      corner(w, asc * size),
      corner(0, asc * size),
    ]
    const xs = corners.map((p) => p.x)
    const ys = corners.map((p) => p.y)
    const x = Math.min(...xs)
    const y = Math.min(...ys)
    const fi = fontOf(fid)
    out.push({
      index: out.length,
      text: text.length > 200 ? text.slice(0, 200) : text,
      fontName: fi.parsed.clean,
      parsed: fi.parsed,
      size: size * geom.userUnit,
      rect: { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y },
      corners,
    })
  }
  // reading order: top to bottom, then left to right (rows within 3 du are one row)
  out.sort((p, q) =>
    Math.abs(p.rect.y - q.rect.y) > 3 ? p.rect.y - q.rect.y : p.rect.x - q.rect.x,
  )
  out.forEach((r, i) => (r.index = i))
  return out
}

export interface StyleGroup {
  key: string
  fontName: string
  parsed: ParsedFont
  /** Size rounded to 0.1. */
  size: number
  chars: number
  /** The longest run of the group; its pixels give the colour. */
  sample: TextRun
}

const round1 = (n: number) => Math.round(n * 10) / 10

/** Distinct font/size/bold/italic combinations of a page, most characters first. Colour is not part of the key. */
export function groupStyles(runs: TextRun[], max = 8): StyleGroup[] {
  const map = new Map<string, StyleGroup>()
  for (const r of runs) {
    const size = round1(r.size)
    const key = `${r.fontName}|${size}|${r.parsed.bold}|${r.parsed.italic}`
    const g = map.get(key)
    const n = r.text.trim().length
    if (g) {
      g.chars += n
      if (r.text.length > g.sample.text.length) g.sample = r
    } else map.set(key, { key, fontName: r.fontName, parsed: r.parsed, size, chars: n, sample: r })
  }
  return [...map.values()].sort((a, b) => b.chars - a.chars).slice(0, max)
}
