/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into number arrays and DOM refs checked just above; `noUncheckedIndexedAccess` makes `!` the least noisy form in this numeric code */
import { PDFDocument, StandardFonts, type PDFFont } from '@cantoo/pdf-lib'
import { fontFile, SUBSET_ORDER, inSubset, type Subset } from './fontCatalog'
import { isControl, normalizeText, type Run, type Unsupported } from './coverage'

export type Family = 'noto' | 'helvetica' | 'times' | 'courier'
export interface FontSpec {
  family: Family
  bold: boolean
  italic: boolean
}
export const FAMILIES: readonly { id: Family; label: string; note: string }[] = [
  { id: 'noto', label: 'Noto Sans', note: 'Latin, Cyrillic, Greek, Vietnamese' },
  { id: 'helvetica', label: 'Helvetica (built in)', note: 'Western European only' },
  { id: 'times', label: 'Times (built in)', note: 'Western European only' },
  { id: 'courier', label: 'Courier (built in)', note: 'Western European only' },
]

/** Text is laid out without kerning and ligatures so that the numbers used for the preview equal what the PDF's /W widths produce. */
export const NO_FEATURES = {
  liga: false,
  clig: false,
  rlig: false,
  calt: false,
  ccmp: false,
  locl: false,
  kern: false,
  mark: false,
  mkmk: false,
} as const

/** Ascent and descent as fractions of the font size (Noto Sans: read from the font files, 1069/-293 per 1000). */
export const METRICS: Record<Family, { ascent: number; descent: number }> = {
  noto: { ascent: 1.069, descent: 0.293 },
  helvetica: { ascent: 0.905, descent: 0.212 },
  times: { ascent: 0.891, descent: 0.216 },
  courier: { ascent: 0.832, descent: 0.3 },
}

interface FkFont {
  unitsPerEm: number
  hasGlyphForCodePoint(cp: number): boolean
  layout(text: string, features?: Record<string, boolean>): { advanceWidth: number }
}
interface FkModule {
  create(b: Uint8Array): FkFont
}

export interface FontServiceDeps {
  /** Fetches one Noto file by name (same-origin). */
  load: (file: string) => Promise<Uint8Array>
  fontkit?: () => Promise<unknown>
}

const stdName = (s: FontSpec): StandardFonts => {
  const { bold: b, italic: i } = s
  switch (s.family) {
    case 'times':
      return b
        ? i
          ? StandardFonts.TimesRomanBoldItalic
          : StandardFonts.TimesRomanBold
        : i
          ? StandardFonts.TimesRomanItalic
          : StandardFonts.TimesRoman
    case 'courier':
      return b
        ? i
          ? StandardFonts.CourierBoldOblique
          : StandardFonts.CourierBold
        : i
          ? StandardFonts.CourierOblique
          : StandardFonts.Courier
    default:
      return b
        ? i
          ? StandardFonts.HelveticaBoldOblique
          : StandardFonts.HelveticaBold
        : i
          ? StandardFonts.HelveticaOblique
          : StandardFonts.Helvetica
  }
}

function candidates(cp: number, current: Subset | null): Subset[] {
  const out = SUBSET_ORDER.filter((s) => inSubset(cp, s))
  if (current && out.includes(current)) return [current, ...out.filter((s) => s !== current)]
  return out
}

export const lineBreakSplit = (t: string): string[] => normalizeText(t).split(/\r\n|\r|\n/)

/**
 * Loads fonts lazily, measures text and embeds fonts in pdf-lib documents. Fonts are our own pinned files; text is
 * checked before layout so a character that no font has is reported instead of becoming a .notdef box.
 */
export class FontService {
  private fkLib: Promise<FkModule> | null = null
  private bytes = new Map<string, Promise<Uint8Array>>()
  private fk = new Map<string, FkFont>()
  private scratch: Promise<PDFDocument> | null = null
  private std = new Map<StandardFonts, PDFFont>()
  private embedded = new WeakMap<PDFDocument, Map<string, PDFFont>>()
  /** Number of network/file loads that happened (for the "first use downloads at most N files" measurement). */
  loads = 0

  constructor(private deps: FontServiceDeps) {}

  private lib(): Promise<FkModule> {
    this.fkLib ??= (
      this.deps.fontkit ?? (async () => (await import('@cantoo/fontkit')).default)
    )() as Promise<FkModule>
    return this.fkLib
  }

  private key(spec: FontSpec, s: Subset) {
    return fontFile(s, spec)
  }

  private fileBytes(file: string): Promise<Uint8Array> {
    let p = this.bytes.get(file)
    if (!p) {
      this.loads++
      p = this.deps.load(file).then((b) => {
        // header check: WOFF files start with "wOFF"
        if (b.length < 64 || b[0] !== 0x77 || b[1] !== 0x4f || b[2] !== 0x46 || b[3] !== 0x46)
          throw new Error(`The font file ${file} is not a WOFF file.`)
        return b
      })
      this.bytes.set(file, p)
      p.catch(() => this.bytes.delete(file))
    }
    return p
  }

  /** Raw file bytes (for registering the same file with the browser). */
  fileBytesFor(file: string): Promise<Uint8Array> {
    return this.fileBytes(file)
  }

  private async scratchDoc() {
    this.scratch ??= PDFDocument.create()
    return this.scratch
  }

  private async stdFont(spec: FontSpec): Promise<PDFFont> {
    const name = stdName(spec)
    let f = this.std.get(name)
    if (!f) {
      f = await (await this.scratchDoc()).embedFont(name)
      this.std.set(name, f)
    }
    return f
  }

  /** Runs and unsupported characters of one line for this font, with every needed font loaded (async). */
  async prepare(
    spec: FontSpec,
    line: string,
  ): Promise<{ runs: Run[]; unsupported: Unsupported[] }> {
    const text = normalizeText(line)
    if (spec.family !== 'noto') {
      const f = await this.stdFont(spec)
      const set = new Set(f.getCharacterSet())
      const unsupported: Unsupported[] = []
      let ok = ''
      let i = 0
      for (const ch of text) {
        const cp = ch.codePointAt(0)!
        if (isControl(cp) || !set.has(cp)) unsupported.push({ index: i, cp, char: ch })
        else ok += ch
        i += ch.length
      }
      return { runs: ok ? [{ text: ok, subset: null }] : [], unsupported }
    }
    const lib = await this.lib()
    const runs: Run[] = []
    const bad: Unsupported[] = []
    let cur: Run | null = null
    let idx = 0
    for (const ch of text) {
      const cp = ch.codePointAt(0)!
      let chosen: Subset | null = null
      if (!isControl(cp)) {
        // published ranges overlap and are not exact: the glyph table of the loaded file decides
        const cands = candidates(cp, cur?.subset ?? null)
        for (const sub of cands) {
          const k = this.key(spec, sub)
          if (!this.fk.has(k)) this.fk.set(k, lib.create(await this.fileBytes(k)))
          if (this.fk.get(k)!.hasGlyphForCodePoint(cp)) {
            chosen = sub
            break
          }
        }
      }
      if (!chosen) {
        bad.push({ index: idx, cp, char: ch })
        cur = null
      } else if (cur && cur.subset === chosen) cur.text += ch
      else runs.push((cur = { text: ch, subset: chosen }))
      idx += ch.length
    }
    return { runs, unsupported: bad }
  }

  /** Width of prepared runs in size units. Fonts must have been prepared first. */
  measureRuns(spec: FontSpec, runs: Run[], size: number): number {
    let w = 0
    for (const r of runs) {
      if (spec.family === 'noto') {
        const font = this.fk.get(this.key(spec, r.subset!))
        if (!font) throw new Error('font not prepared')
        w += (font.layout(r.text, { ...NO_FEATURES }).advanceWidth * size) / font.unitsPerEm
      } else {
        const f = this.std.get(stdName(spec))
        if (!f) throw new Error('font not prepared')
        w += f.widthOfTextAtSize(r.text, size)
      }
    }
    return w
  }

  /** Embed (cached per document) the font for one run. Subsetted, so only used glyphs enter the PDF. */
  async embedFor(doc: PDFDocument, spec: FontSpec, subset: Subset | null): Promise<PDFFont> {
    let m = this.embedded.get(doc)
    if (!m) this.embedded.set(doc, (m = new Map()))
    const k = spec.family === 'noto' ? this.key(spec, subset!) : stdName(spec)
    let f = m.get(k)
    if (!f) {
      if (spec.family === 'noto') {
        const lib = await this.lib()
        doc.registerFontkit(lib as never)
        f = await doc.embedFont(await this.fileBytes(k), {
          subset: true,
          features: { ...NO_FEATURES },
        })
      } else f = await doc.embedFont(stdName(spec))
      m.set(k, f)
    }
    return f
  }
}
