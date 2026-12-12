// @vitest-environment node
import { readFileSync } from 'node:fs'
import { PDFDocument } from '@cantoo/pdf-lib'
import { SUBSET_ORDER, subsetFor, inSubset, type Subset } from './fontCatalog'
import { splitRuns, normalizeText, unsupportedMessage } from './coverage'
import { testFonts } from './testFonts'
import fixture from './noto-cmap.fixture.json'

const FX = fixture as Record<string, { fsType: number; cps: number[] }>
const regular = (s: Subset) => new Set(FX[`${s}-400-normal`]!.cps)
const union = new Set<number>()
for (const s of SUBSET_ORDER) for (const c of regular(s)) union.add(c)

describe('Noto Sans coverage (oracle: fontTools cmap read from the same files)', () => {
  it('T-FN1a: every code point of every subset file is selected to a subset whose glyph table has it', async () => {
    const svc = testFonts()
    const spec = { family: 'noto', bold: false, italic: false } as const
    let n = 0
    for (const cp of union) {
      if (cp < 0x20 || (cp >= 0x7f && cp <= 0x9f)) continue
      const ch = String.fromCodePoint(cp)
      if (ch.normalize('NFC') !== ch) continue // singletons such as U+0374 are rewritten by NFC on purpose
      const { runs, unsupported } = await svc.prepare(spec, ch)
      expect(unsupported, `U+${cp.toString(16)}`).toEqual([])
      expect(runs.length).toBe(1)
      // oracle: the chosen subset's cmap (fontTools) really has it
      expect(regular(runs[0]!.subset!).has(cp), `U+${cp.toString(16)} in ${runs[0]!.subset}`).toBe(
        true,
      )
      n++
    }
    expect(n).toBeGreaterThan(2000)
  }, 120_000)

  it('T-FN1b: code points no subset has are reported, never written (checks, ballot boxes, emoji, CJK, Arabic, Devanagari)', async () => {
    const svc = testFonts()
    const spec = { family: 'noto', bold: true, italic: false } as const
    const absent = [
      0x2713, 0x2714, 0x2610, 0x2611, 0x2612, 0x1f600, 0x4e2d, 0x3042, 0xac00, 0x0627, 0x05d0,
      0x0915, 0x0e01, 0x0001, 0x007f,
    ]
    for (const cp of absent) {
      expect(union.has(cp)).toBe(false)
      const { runs, unsupported } = await svc.prepare(spec, `a${String.fromCodePoint(cp)}b`)
      expect(unsupported.map((u) => u.cp)).toEqual([cp])
      expect(runs.map((r) => r.text).join('')).toBe('ab')
    }
    // randomised: every cp 0..0x3000 not in the union is unsupported
    let bad = 0
    for (let cp = 0x20; cp < 0x3000; cp += 7) {
      if (cp >= 0x7f && cp <= 0x9f) continue
      const { unsupported } = await svc.prepare(spec, String.fromCodePoint(cp))
      if (union.has(cp) === unsupported.length > 0) bad++
    }
    expect(bad).toBe(0)
  }, 120_000)

  it('T-FN1c: for every style the supported set equals the union of its files cmaps (italic lacks U+20C0, found by this test)', async () => {
    const svc = testFonts()
    for (const [bold, italic, tag] of [
      [true, false, '700-normal'],
      [false, true, '400-italic'],
      [true, true, '700-italic'],
    ] as const) {
      const styleUnion = new Set<number>()
      for (const s of SUBSET_ORDER) for (const c of FX[`${s}-${tag}`]!.cps) styleUnion.add(c)
      const spec = { family: 'noto', bold, italic } as const
      let bad = 0
      for (const cp of new Set([...union, ...styleUnion])) {
        if (cp < 0x20 || (cp >= 0x7f && cp <= 0x9f)) continue
        if (String.fromCodePoint(cp).normalize('NFC') !== String.fromCodePoint(cp)) continue
        const { unsupported } = await svc.prepare(spec, String.fromCodePoint(cp))
        if (styleUnion.has(cp) === unsupported.length > 0) bad++
      }
      expect(bad, tag).toBe(0)
    }
  }, 120_000)

  it('OS/2 fsType is 0 (installable embedding) in every shipped file', () => {
    for (const [k, v] of Object.entries(FX)) expect(v.fsType, k).toBe(0)
  })

  it('subset selection prefers the current run and covers the documented scripts', () => {
    expect(subsetFor(0x41)).toBe('latin')
    expect(subsetFor(0x41, 'cyrillic')).toBe('latin')
    expect(subsetFor(0x416)).toBe('cyrillic')
    expect(subsetFor(0x3b1)).toBe('greek')
    expect(subsetFor(0x1ea1)).toBe('vietnamese')
    expect(subsetFor(0x2713)).toBeNull()
    expect(inSubset(0x1f00, 'greek-ext')).toBe(true)
  })

  it('splitRuns: mixed Latin, Cyrillic and Greek become separate runs, text is preserved', () => {
    const { runs, unsupported } = splitRuns('Hello Привет γειά Ω')
    expect(unsupported).toEqual([])
    expect(runs.map((r) => r.text).join('')).toBe('Hello Привет γειά Ω')
    expect(new Set(runs.map((r) => r.subset))).toEqual(new Set(['latin', 'cyrillic', 'greek']))
  })

  it('T-FN5: NFC normalisation makes decomposed Vietnamese identical to precomposed', () => {
    const dec = 'Việt'
    expect(normalizeText(dec)).toBe(normalizeText('Việt'))
    expect(normalizeText('a\tb')).toBe('a b')
  })

  it('refusal message names the character, its code point and the supported scripts', () => {
    const m = unsupportedMessage([{ index: 0, cp: 0x2713, char: '✓' }], 'Text box')
    expect(m).toContain('U+2713')
    expect(m).toContain('Cyrillic')
  })

  it('T-FN3 / FN4: embedded output uses one subset font per used style and subset, no ligature glyphs, small streams', async () => {
    const svc = testFonts()
    const doc = await PDFDocument.create()
    const spec = { family: 'noto', bold: false, italic: false } as const
    const { runs } = await svc.prepare(spec, 'office fi fl ffi')
    const f = await svc.embedFor(doc, spec, runs[0]!.subset)
    const f2 = await svc.embedFor(doc, spec, runs[0]!.subset)
    expect(f2).toBe(f)
    const page = doc.addPage([300, 100])
    page.drawText('office fi fl ffi', { x: 10, y: 10, size: 12, font: f })
    const bytes = await doc.save()
    const full = readFileSync(
      'node_modules/@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff',
    ).length
    expect(bytes.length).toBeLessThan(full) // a subset, not the whole font
    // width equals our measurement (no kerning, no ligatures)
    expect(svc.measureRuns(spec, runs, 12)).toBeCloseTo(
      f.widthOfTextAtSize('office fi fl ffi', 12),
      6,
    )
  })
})
