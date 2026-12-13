/* eslint-disable @typescript-eslint/no-non-null-assertion -- numeric layout code over arrays whose indices are checked by the surrounding loops */
import type { Subset } from '../fonts/fontCatalog'
import { unsupportedMessage } from '../fonts/coverage'
import { FontService, METRICS, type FontSpec } from '../fonts/fontService'
import { MdError } from './errors'
import { MAX_NESTING, type Block, type Span, type Style } from './parse'
import { MARGINS, MAX_FONT, MAX_PAGES, MIN_FONT, PAGE_SIZES, type MdOptions } from './options'

export {
  DEFAULT_MD_OPTIONS,
  MARGINS,
  MAX_FONT,
  MAX_PAGES,
  MIN_FONT,
  PAGE_SIZES,
  type MarginId,
  type MdOptions,
  type PageSizeId,
} from './options'

export type RGB = [number, number, number]
export interface TextOp {
  x: number
  /** Baseline, measured down from the top of the page. */
  base: number
  size: number
  spec: FontSpec
  subset: Subset | null
  text: string
  color: RGB
}
export interface RectOp {
  x: number
  y: number
  w: number
  h: number
  fill?: RGB
  stroke?: RGB
}
export interface LineOp {
  x1: number
  y1: number
  x2: number
  y2: number
  width: number
  color: RGB
}
export interface LinkOp {
  x: number
  y: number
  w: number
  h: number
  uri: string
}
export interface LaidPage {
  under: RectOp[]
  text: TextOp[]
  over: LineOp[]
  links: LinkOp[]
}
export interface LaidDoc {
  pages: LaidPage[]
  width: number
  height: number
  margin: number
}

const INK: RGB = [0.1, 0.1, 0.12]
const LINK: RGB = [0.05, 0.25, 0.65]
const GREY_BAR: RGB = [0.62, 0.65, 0.7]
const CODE_BG: RGB = [0.95, 0.95, 0.96]
const HEAD_BG: RGB = [0.92, 0.93, 0.95]
const RULE: RGB = [0.6, 0.62, 0.66]
const EPS = 0.01

interface Piece {
  ch: string
  w: number
  spec: FontSpec
  subset: Subset | null
  size: number
  style: Style
}
interface Seg {
  text: string
  x: number
  w: number
  spec: FontSpec
  subset: Subset | null
  size: number
  style: Style
}
interface Line {
  segs: Seg[]
  width: number
}

const HEADING_SCALE = [2, 1.6, 1.3, 1.15, 1.05, 1]

/** Everything the layout needs besides the blocks: page geometry, fonts and the measuring cache. */
class Measurer {
  private cache = new Map<string, number>()
  constructor(private svc: FontService) {}
  width(spec: FontSpec, subset: Subset | null, ch: string, size: number): number {
    const k = `${spec.family}${spec.bold ? 'b' : ''}${spec.italic ? 'i' : ''}|${subset ?? ''}|${ch}`
    let w = this.cache.get(k)
    if (w === undefined) {
      w = this.svc.measureRuns(spec, [{ text: ch, subset }], 1)
      this.cache.set(k, w)
    }
    return w * size
  }
}

const around = (s: string) => {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > 40 ? `${t.slice(0, 40)}...` : t
}

export class Layouter {
  private pages: LaidPage[] = []
  private y = 0
  private gap = 0
  private readonly top: number
  private readonly bottom: number
  private readonly W: number
  private readonly H: number
  private readonly m: number
  private page!: LaidPage
  private decos: { kind: 'quote' | 'code'; x: number; w: number; y: number; page: LaidPage }[] = []
  private markers: { text: string; x: number; size: number; w: number }[] = []
  private meas: Measurer
  private bodyLh: number

  constructor(
    private svc: FontService,
    private o: MdOptions,
  ) {
    this.W = PAGE_SIZES[o.page].w
    this.H = PAGE_SIZES[o.page].h
    this.m = (MARGINS[o.margin].mm * 72) / 25.4
    this.top = this.m
    this.bottom = this.H - this.m
    this.meas = new Measurer(svc)
    this.bodyLh = o.fontSize * 1.45
    this.newPage()
  }

  // ---- pages and spacing -------------------------------------------------------------------------------------

  private newPage() {
    for (const d of this.decos) this.closeDeco(d, this.bottom)
    if (this.pages.length >= MAX_PAGES)
      throw new MdError(
        `The document is longer than ${MAX_PAGES} pages, which is this tool's limit. Split the Markdown into parts.`,
      )
    this.page = { under: [], text: [], over: [], links: [] }
    this.pages.push(this.page)
    this.y = this.top
    this.gap = 0
    for (const d of this.decos) {
      d.page = this.page
      d.y = this.top
    }
  }
  private atTop() {
    return this.y <= this.top + EPS
  }
  private space(h: number) {
    this.gap = Math.max(this.gap, h)
  }
  /** Reserve `h` points for the first piece of a block; start a new page when it does not fit. */
  private need(h: number) {
    if (this.atTop()) {
      this.gap = 0
      return
    }
    if (this.y + this.gap + h > this.bottom + EPS) this.newPage()
    else this.y += this.gap
    this.gap = 0
  }
  private closeDeco(d: (typeof this.decos)[number], yEnd: number) {
    const h = yEnd - d.y
    if (h <= EPS) return
    if (d.kind === 'quote') d.page.under.push({ x: d.x, y: d.y, w: 2.5, h, fill: GREY_BAR })
    else d.page.under.push({ x: d.x, y: d.y, w: d.w, h, fill: CODE_BG })
  }
  private beginDeco(kind: 'quote' | 'code', x: number, w: number) {
    const d = { kind, x, w, y: this.y, page: this.page }
    this.decos.push(d)
    return d
  }
  private endDeco(d: (typeof this.decos)[number]) {
    this.closeDeco(d, this.y)
    this.decos.splice(this.decos.indexOf(d), 1)
  }

  // ---- inline layout -----------------------------------------------------------------------------------------

  private specFor(st: Style, bold: boolean): FontSpec {
    return st.code
      ? { family: 'courier', bold: st.bold || bold, italic: st.italic }
      : { family: 'noto', bold: st.bold || bold, italic: st.italic }
  }

  private async pieces(spans: Span[], size: number, bold: boolean): Promise<(Piece | 'br')[]> {
    const out: (Piece | 'br')[] = []
    for (const s of spans) {
      if ('br' in s) {
        out.push('br')
        continue
      }
      if (!s.text) continue
      const spec = this.specFor(s.style, bold)
      const sz = s.style.code ? size * 0.9 : size
      const { runs, unsupported } = await this.svc.prepare(spec, s.text)
      if (unsupported.length)
        throw new MdError(unsupportedMessage(unsupported, `Near "${around(s.text)}"`))
      for (const r of runs)
        for (const ch of r.text)
          out.push({
            ch,
            w: this.meas.width(spec, r.subset, ch, sz),
            spec,
            subset: r.subset,
            size: sz,
            style: s.style,
          })
    }
    return out
  }

  private mkLine(ps: Piece[]): Line {
    const segs: Seg[] = []
    let x = 0
    for (const p of ps) {
      const last = segs[segs.length - 1]
      if (
        last &&
        last.style === p.style &&
        last.subset === p.subset &&
        last.spec === p.spec &&
        last.size === p.size
      ) {
        last.text += p.ch
        last.w += p.w
      } else
        segs.push({
          text: p.ch,
          x,
          w: p.w,
          spec: p.spec,
          subset: p.subset,
          size: p.size,
          style: p.style,
        })
      x += p.w
    }
    return { segs, width: x }
  }

  /** Greedy wrapping at spaces; a word wider than the line is broken between characters. */
  private async wrap(spans: Span[], width: number, size: number, bold: boolean): Promise<Line[]> {
    const ps = await this.pieces(spans, size, bold)
    const lines: Line[] = []
    let line: Piece[] = []
    let lw = 0
    let spaces: Piece[] = []
    let sw = 0
    const flush = () => {
      lines.push(this.mkLine(line))
      line = []
      lw = 0
    }
    let word: Piece[] = []
    const endWord = () => {
      if (!word.length) return
      const ww = word.reduce((a, p) => a + p.w, 0)
      if (line.length && lw + sw + ww <= width + EPS) {
        line.push(...spaces, ...word)
        lw += sw + ww
      } else {
        if (line.length) flush()
        if (ww <= width + EPS) {
          line.push(...word)
          lw = ww
        } else {
          for (const p of word) {
            if (line.length && lw + p.w > width + EPS) flush()
            line.push(p)
            lw += p.w
          }
        }
      }
      spaces = []
      sw = 0
      word = []
    }
    for (const p of ps) {
      if (p === 'br') {
        endWord()
        flush()
        spaces = []
        sw = 0
      } else if (p.ch === ' ') {
        endWord()
        if (line.length) {
          spaces.push(p)
          sw += p.w
        }
      } else word.push(p)
    }
    endWord()
    if (line.length || lines.length === 0) flush()
    return lines
  }

  // ---- drawing a laid-out line --------------------------------------------------------------------------------

  private baseOff(lh: number, size: number) {
    const m = METRICS.noto
    return (lh - (m.ascent + m.descent) * size) / 2 + m.ascent * size
  }

  private emitLine(l: Line, x: number, y: number, lh: number, size: number) {
    const base = y + this.baseOff(lh, size)
    for (const mk of this.markers.splice(0))
      this.page.text.push({
        x: mk.x,
        base,
        size: mk.size,
        spec: { family: 'noto', bold: false, italic: false },
        subset: 'latin',
        text: mk.text,
        color: INK,
      })
    for (const s of l.segs) {
      const link = s.style.link !== null
      this.page.text.push({
        x: x + s.x,
        base,
        size: s.size,
        spec: s.spec,
        subset: s.subset,
        text: s.text,
        color: link ? LINK : INK,
      })
      if (s.style.code && !s.style.link)
        this.page.under.push({
          x: x + s.x - 1,
          y: base - METRICS.courier.ascent * s.size - 1,
          w: s.w + 2,
          h: (METRICS.courier.ascent + METRICS.courier.descent) * s.size + 2,
          fill: CODE_BG,
        })
      if (link)
        this.page.over.push({
          x1: x + s.x,
          y1: base + 0.12 * s.size,
          x2: x + s.x + s.w,
          y2: base + 0.12 * s.size,
          width: 0.6,
          color: LINK,
        })
      if (s.style.del)
        this.page.over.push({
          x1: x + s.x,
          y1: base - 0.3 * s.size,
          x2: x + s.x + s.w,
          y2: base - 0.3 * s.size,
          width: 0.6,
          color: INK,
        })
      if (s.style.link)
        this.page.links.push({
          x: x + s.x,
          y: base - METRICS.noto.ascent * s.size,
          w: s.w,
          h: (METRICS.noto.ascent + METRICS.noto.descent) * s.size,
          uri: s.style.link,
        })
    }
  }

  // ---- blocks ------------------------------------------------------------------------------------------------

  /** Lines of one paragraph with 2-line widow/orphan control (short paragraphs stay together). */
  private placeLines(lines: Line[], x: number, lh: number, size: number) {
    let i = 0
    const n = lines.length
    while (i < n) {
      const cap = Math.max(1, Math.floor((this.bottom - this.y + EPS) / lh))
      const rem = n - i
      let take = rem
      if (rem > cap) {
        if (n < 4 && !this.atTop()) take = 0
        else {
          take = Math.min(cap, rem - 2)
          if ((i === 0 && take < 2) || take < 1) take = this.atTop() ? Math.max(1, cap) : 0
        }
      }
      if (take === 0) {
        this.newPage()
        continue
      }
      for (let k = 0; k < take; k++) {
        this.emitLine(lines[i + k]!, x, this.y, lh, size)
        this.y += lh
      }
      i += take
      if (i < n) this.newPage()
    }
  }

  async blocks(bs: Block[], x: number, w: number, depth: number, tight: boolean): Promise<void> {
    for (const b of bs) await this.block(b, x, w, Math.min(depth, MAX_NESTING), tight)
  }

  private async block(b: Block, x: number, w: number, depth: number, tight: boolean) {
    const S = this.o.fontSize
    switch (b.t) {
      case 'heading': {
        const size = S * HEADING_SCALE[b.level - 1]!
        const lh = size * 1.25
        const lines = await this.wrap(b.spans, w, size, true)
        this.space(size * (b.level <= 2 ? 0.9 : 0.7))
        // keep with next: the heading and at least two lines of what follows stay together
        this.need(lines.length * lh + 2 * this.bodyLh)
        for (const l of lines) {
          if (this.y + lh > this.bottom + EPS) this.newPage()
          this.emitLine(l, x, this.y, lh, size)
          this.y += lh
        }
        this.space(size * 0.4)
        break
      }
      case 'para': {
        const lines = await this.wrap(b.spans, w, S, false)
        this.space(S * 0.6)
        this.need(Math.min(lines.length, 2) * this.bodyLh)
        this.placeLines(lines, x, this.bodyLh, S)
        this.space(tight ? S * 0.2 : S * 0.6)
        break
      }
      case 'hr': {
        this.space(S * 0.6)
        this.need(S)
        this.page.over.push({
          x1: x,
          y1: this.y + S / 2,
          x2: x + w,
          y2: this.y + S / 2,
          width: 0.8,
          color: RULE,
        })
        this.y += S
        this.space(S * 0.6)
        break
      }
      case 'quote': {
        this.space(S * 0.4)
        this.need(this.bodyLh)
        const d = this.beginDeco('quote', x, 2.5)
        const ind = depth >= MAX_NESTING ? 0 : S * 1.1
        await this.blocks(b.blocks, x + ind, w - ind, depth + 1, false)
        this.endDeco(d)
        this.space(S * 0.6)
        break
      }
      case 'code':
        await this.code(b.text, x, w)
        break
      case 'list':
        await this.list(b, x, w, depth)
        break
      case 'table':
        await this.table(b, x, w)
        break
    }
  }

  private async code(text: string, x: number, w: number) {
    const S = this.o.fontSize
    const size = S * 0.85
    const lh = size * 1.35
    const pad = 5
    const spec: FontSpec = { family: 'courier', bold: false, italic: false }
    const innerW = w - 2 * pad
    await this.svc.prepare(spec, 'M')
    const cw = this.meas.width(spec, null, 'M', size)
    const per = Math.max(1, Math.floor((innerW + EPS) / cw))
    const style: Style = { bold: false, italic: false, code: true, del: false, link: null }
    const lines: Line[] = []
    for (const raw of text.replace(/\t/g, '    ').split(/\r\n|\r|\n/)) {
      const { runs, unsupported } = await this.svc.prepare(spec, raw)
      if (unsupported.length)
        throw new MdError(unsupportedMessage(unsupported, `In a code block near "${around(raw)}"`))
      const t = runs.map((r) => r.text).join('')
      const chars = Array.from(t)
      if (chars.length === 0) lines.push({ segs: [], width: 0 })
      for (let i = 0; i < chars.length; i += per) {
        const part = chars.slice(i, i + per).join('')
        lines.push({
          segs: [
            {
              text: part,
              x: 0,
              w: cw * part.length,
              spec,
              subset: null,
              size,
              style: { ...style, code: false },
            },
          ],
          width: cw * part.length,
        })
      }
    }
    this.space(S * 0.6)
    this.need(Math.min(lines.length, 3) * lh + 2 * pad)
    const d = this.beginDeco('code', x, w)
    this.y += pad
    for (const l of lines) {
      if (this.y + lh > this.bottom - pad + EPS && !this.atTopPlus(pad)) {
        this.y += pad
        this.newPage()
        this.y += pad
      }
      this.emitLine(l, x + pad, this.y, lh, size)
      this.y += lh
    }
    this.y += pad
    this.endDeco(d)
    this.space(S * 0.6)
  }
  private atTopPlus(pad: number) {
    return this.y <= this.top + pad + EPS
  }

  private async list(b: Extract<Block, { t: 'list' }>, x: number, w: number, depth: number) {
    const S = this.o.fontSize
    const markers = b.items.map((_, i) =>
      b.ordered ? `${b.start + i}.` : depth % 2 === 0 ? '•' : '–',
    )
    const mw = Math.max(
      ...markers.map((m) =>
        Array.from(m).reduce(
          (a, ch) =>
            a + this.meas.width({ family: 'noto', bold: false, italic: false }, 'latin', ch, S),
          0,
        ),
      ),
    )
    const flat = depth >= MAX_NESTING
    const indent = flat ? 0 : Math.max(S * 1.5, mw + S * 0.6)
    this.space(S * 0.4)
    for (let i = 0; i < b.items.length; i++) {
      const blocks = b.items[i]!
      const mWidth = Array.from(markers[i]!).reduce(
        (a, ch) =>
          a + this.meas.width({ family: 'noto', bold: false, italic: false }, 'latin', ch, S),
        0,
      )
      this.space(b.loose ? S * 0.5 : S * 0.2)
      if (!flat)
        this.markers.push({
          text: markers[i]!,
          x: x + indent - S * 0.4 - mWidth,
          size: S,
          w: mWidth,
        })
      if (blocks.length === 0) {
        this.need(this.bodyLh)
        this.emitLine({ segs: [], width: 0 }, x, this.y, this.bodyLh, S)
        this.y += this.bodyLh
      } else await this.blocks(blocks, x + indent, w - indent, depth + 1, !b.loose)
    }
    this.markers.length = 0
    this.space(S * 0.6)
  }

  private async table(b: Extract<Block, { t: 'table' }>, x: number, w: number) {
    const S = this.o.fontSize
    const size = S * 0.95
    const lh = size * 1.35
    const pad = 4
    const cols = b.head.length
    if (cols === 0) return
    const textLen = (c: Span[]) => c.reduce((a, s) => a + ('text' in s ? s.text.length : 1), 0)
    // Fixed column widths from the content length (clamped), so every page of a table lines up.
    const weights = Array.from({ length: cols }, (_, j) =>
      Math.min(
        40,
        Math.max(6, textLen(b.head[j] ?? []), ...b.rows.map((r) => textLen(r[j] ?? []))),
      ),
    )
    const total = weights.reduce((a, v) => a + v, 0)
    const widths = weights.map((v) => (w * v) / total)
    const xs = widths.map((_, j) => x + widths.slice(0, j).reduce((a, v) => a + v, 0))
    const rows = [b.head, ...b.rows.map((r) => Array.from({ length: cols }, (_, j) => r[j] ?? []))]
    this.space(S * 0.6)
    let first = true
    for (let ri = 0; ri < rows.length; ri++) {
      const head = ri === 0
      const cells: Line[][] = []
      for (let j = 0; j < cols; j++)
        cells.push(await this.wrap(rows[ri]![j]!, widths[j]! - 2 * pad, size, head))
      const n = Math.max(...cells.map((c) => c.length))
      let done = 0
      while (done < n) {
        const rem = n - done
        const minH = Math.min(rem, 1 + (first ? 1 : 0)) * lh + 2 * pad
        if (first) {
          this.need(minH + lh)
          first = false
        } else if (this.y + minH > this.bottom + EPS) this.newPage()
        const cap = Math.max(1, Math.floor((this.bottom - this.y - 2 * pad + EPS) / lh))
        let take = Math.min(rem, cap)
        if (take < rem && !this.atTop() && rem * lh + 2 * pad <= this.bottom - this.top) {
          // whole row fits on a fresh page: move it instead of splitting
          this.newPage()
          take = Math.min(rem, Math.max(1, Math.floor((this.bottom - this.y - 2 * pad + EPS) / lh)))
        }
        const h = take * lh + 2 * pad
        for (let j = 0; j < cols; j++) {
          this.page.under.push({
            x: xs[j]!,
            y: this.y,
            w: widths[j]!,
            h,
            stroke: RULE,
            ...(head ? { fill: HEAD_BG } : {}),
          })
          for (let k = 0; k < take; k++) {
            const l = cells[j]![done + k]
            if (l) this.emitLine(l, xs[j]! + pad, this.y + pad + k * lh, lh, size)
          }
        }
        this.y += h
        done += take
        if (done < n) this.newPage()
      }
    }
    this.space(S * 0.8)
  }

  finish(): LaidDoc {
    const last = this.pages[this.pages.length - 1]!
    if (
      this.pages.length > 1 &&
      last.text.length === 0 &&
      last.under.length === 0 &&
      last.over.length === 0
    )
      this.pages.pop()
    return { pages: this.pages, width: this.W, height: this.H, margin: this.m }
  }
}

export async function layoutBlocks(
  blocks: Block[],
  o: MdOptions,
  svc: FontService,
): Promise<LaidDoc> {
  if (!(o.fontSize >= MIN_FONT && o.fontSize <= MAX_FONT))
    throw new MdError(`The base font size must be between ${MIN_FONT} and ${MAX_FONT} points.`)
  const lay = new Layouter(svc, o)
  const m = (MARGINS[o.margin].mm * 72) / 25.4
  await lay.blocks(blocks, m, PAGE_SIZES[o.page].w - 2 * m, 0, false)
  return lay.finish()
}
