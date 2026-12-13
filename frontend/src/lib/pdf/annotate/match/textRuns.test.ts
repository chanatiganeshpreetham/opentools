// @vitest-environment node
import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont } from '@cantoo/pdf-lib'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { testFonts } from '../../fonts/testFonts'
import { resolveGeom } from '../../geometry/pageGeometry'
import { rng } from '../../geometry/testSpecs'
import { groupStyles, readRuns, type PageLike } from './textRuns'
import { toFontSpec } from './fontName'

type Std = keyof typeof StandardFonts
const FONTS: { std: Std; bold: boolean; italic: boolean; cat: 'sans' | 'serif' | 'mono' }[] = [
  { std: 'Helvetica', bold: false, italic: false, cat: 'sans' },
  { std: 'HelveticaBold', bold: true, italic: false, cat: 'sans' },
  { std: 'HelveticaOblique', bold: false, italic: true, cat: 'sans' },
  { std: 'HelveticaBoldOblique', bold: true, italic: true, cat: 'sans' },
  { std: 'TimesRoman', bold: false, italic: false, cat: 'serif' },
  { std: 'TimesRomanBold', bold: true, italic: false, cat: 'serif' },
  { std: 'TimesRomanItalic', bold: false, italic: true, cat: 'serif' },
  { std: 'TimesRomanBoldItalic', bold: true, italic: true, cat: 'serif' },
  { std: 'Courier', bold: false, italic: false, cat: 'mono' },
  { std: 'CourierBold', bold: true, italic: false, cat: 'mono' },
  { std: 'CourierOblique', bold: false, italic: true, cat: 'mono' },
  { std: 'CourierBoldOblique', bold: true, italic: true, cat: 'mono' },
]

async function open(bytes: Uint8Array) {
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    useSystemFonts: true,
    verbosity: 0,
    fontExtraProperties: true,
  })
  return { task, doc: await task.promise }
}

interface Case {
  font: (typeof FONTS)[number]
  size: number
  rotate: 0 | 90 | 180 | 270
  userUnit: number
  text: string
  x: number
  y: number
}

describe('text runs from pdf.js: size, font style and placement against known fixtures', () => {
  it('240 random pages: size within 0.5 pt, bold/italic/category right, run corner at the drawn origin', async () => {
    const r = rng(2024)
    const doc = await PDFDocument.create()
    const fonts = new Map<Std, PDFFont>()
    for (const f of FONTS) fonts.set(f.std, await doc.embedFont(StandardFonts[f.std]))
    const cases: Case[] = []
    for (let i = 0; i < 240; i++) {
      const font = FONTS[i % FONTS.length]!
      const rotate = ([0, 90, 180, 270] as const)[Math.floor(r() * 4)]!
      const userUnit = i % 17 === 0 ? 2 : 1
      const size = [7, 8, 9.5, 10, 11, 12, 14, 18, 24, 36, 48][Math.floor(r() * 11)]!
      const c: Case = {
        font,
        size,
        rotate,
        userUnit,
        text: `Sample ${i}`,
        x: 40 + r() * 200,
        y: 60 + r() * 400,
      }
      const page = doc.addPage([500, 600])
      page.setRotation(degrees(rotate))
      if (userUnit !== 1)
        page.node.set(doc.context.obj('UserUnit') as never, doc.context.obj(userUnit) as never)
      page.drawText(c.text, {
        x: c.x,
        y: c.y,
        size,
        font: fonts.get(font.std)!,
        color: rgb(r(), r(), r()),
      })
      cases.push(c)
    }
    const { task, doc: pdf } = await open(await doc.save())
    let worstSize = 0
    let worstPos = 0
    let n = 0
    for (let i = 0; i < cases.length; i++) {
      const c = cases[i]!
      const page = await pdf.getPage(i + 1)
      const vp = page.getViewport({ scale: 1 })
      const geom = resolveGeom({
        mediaBox: page.view,
        rotate: page.rotate,
        userUnit: page.userUnit,
      })
      const runs = await readRuns(page as unknown as PageLike, geom)
      const run = runs.find((q) => q.text.startsWith('Sample'))
      expect(run, `page ${i + 1}`).toBeDefined()
      expect(Math.abs(run!.size - c.size * c.userUnit)).toBeLessThanOrEqual(0.5)
      worstSize = Math.max(worstSize, Math.abs(run!.size - c.size * c.userUnit))
      expect(run!.parsed.bold, `${c.font.std} p${i + 1}`).toBe(c.font.bold)
      expect(run!.parsed.italic, `${c.font.std} p${i + 1}`).toBe(c.font.italic)
      expect(run!.parsed.category, `${c.font.std} p${i + 1}`).toBe(c.font.cat)
      // independent position oracle: pdf.js' own viewport conversion of the drawn origin
      const [ox, oy] = vp.convertToViewportPoint(c.x, c.y)
      const d = Math.hypot(run!.corners[0]!.x - ox!, run!.corners[0]!.y - oy!)
      // corners[0] is the descent corner, a fraction of the font size away from the baseline origin
      const maxOff = c.size * c.userUnit * 0.35
      worstPos = Math.max(worstPos, d)
      expect(d).toBeLessThanOrEqual(maxOff)
      // the run box contains the baseline origin
      const { x, y, w, h } = run!.rect
      expect(ox!).toBeGreaterThanOrEqual(x - 0.5)
      expect(ox!).toBeLessThanOrEqual(x + w + 0.5)
      expect(oy!).toBeGreaterThanOrEqual(y - 0.5)
      expect(oy!).toBeLessThanOrEqual(y + h + 0.5)
      n++
    }
    console.log(
      `text runs: ${n} pages, worst size error ${worstSize.toFixed(4)} pt, worst descent-corner offset ${worstPos.toFixed(2)} du`,
    )
    await task.destroy()
  })

  it('embedded subset Noto fonts: prefix stripped, bold and italic read, category sans', async () => {
    const fonts = testFonts()
    const doc = await PDFDocument.create()
    for (const [bold, italic] of [
      [false, false],
      [true, false],
      [false, true],
      [true, true],
    ] as const) {
      const spec = { family: 'noto' as const, bold, italic }
      const prep = await fonts.prepare(spec, 'Hello style')
      const sub = prep.runs[0]!.subset
      const f = await fonts.embedFor(doc, spec, sub)
      doc.addPage([300, 200]).drawText('Hello style', { x: 20, y: 100, size: 16, font: f })
    }
    const { task, doc: pdf } = await open(await doc.save())
    const want = [
      [false, false],
      [true, false],
      [false, true],
      [true, true],
    ]
    for (let i = 0; i < 4; i++) {
      const page = await pdf.getPage(i + 1)
      const geom = resolveGeom({
        mediaBox: page.view,
        rotate: page.rotate,
        userUnit: page.userUnit,
      })
      const runs = await readRuns(page as unknown as PageLike, geom)
      const run = runs.find((q) => q.text.includes('Hello'))!
      expect(run.fontName).not.toMatch(/^[A-Z]{6}\+/)
      expect(run.fontName.toLowerCase()).toContain('noto')
      expect([run.parsed.bold, run.parsed.italic]).toEqual(want[i])
      expect(run.parsed.category).toBe('sans')
      expect(toFontSpec(run.parsed).family).toBe('noto')
    }
    await task.destroy()
  })

  it('groups distinct styles by characters and caps the list; empty and whitespace runs are ignored', async () => {
    const doc = await PDFDocument.create()
    const h = await doc.embedFont(StandardFonts.Helvetica)
    const b = await doc.embedFont(StandardFonts.TimesRomanBold)
    const p = doc.addPage([400, 400])
    p.drawText('Body text one', { x: 20, y: 300, size: 12, font: h })
    p.drawText('Body text two longer', { x: 20, y: 280, size: 12, font: h })
    p.drawText('Heading', { x: 20, y: 350, size: 24, font: b })
    p.drawText('   ', { x: 20, y: 250, size: 12, font: h })
    for (let i = 0; i < 12; i++)
      p.drawText(`s${i}`, { x: 20 + i * 20, y: 100, size: 6 + i, font: h })
    const { task, doc: pdf } = await open(await doc.save())
    const page = await pdf.getPage(1)
    const runs = await readRuns(
      page as unknown as PageLike,
      resolveGeom({ mediaBox: page.view, rotate: 0, userUnit: 1 }),
    )
    expect(runs.some((q) => !q.text.trim())).toBe(false)
    const g = groupStyles(runs)
    expect(g.length).toBeLessThanOrEqual(8)
    expect(g[0]).toMatchObject({ size: 12, fontName: 'Helvetica' })
    expect(g[0]!.chars).toBeGreaterThanOrEqual(33)
    expect(groupStyles(runs, 100).find((x) => x.fontName === 'Times-Bold')).toMatchObject({
      size: 24,
      parsed: { bold: true, category: 'serif' },
    })
    await task.destroy()
  })

  it('a page with no text gives no runs (scanned pages use the pixel pick); runs are capped', async () => {
    const doc = await PDFDocument.create()
    doc
      .addPage([200, 200])
      .drawRectangle({ x: 10, y: 10, width: 50, height: 50, color: rgb(1, 0, 0) })
    const many = doc.addPage([600, 600])
    const f = await doc.embedFont(StandardFonts.Helvetica)
    for (let i = 0; i < 700; i++)
      many.drawText(`w${i}`, {
        x: 5 + (i % 20) * 28,
        y: 580 - Math.floor(i / 20) * 15,
        size: 8,
        font: f,
      })
    const { task, doc: pdf } = await open(await doc.save())
    const p1 = await pdf.getPage(1)
    expect(
      await readRuns(
        p1 as unknown as PageLike,
        resolveGeom({ mediaBox: p1.view, rotate: 0, userUnit: 1 }),
      ),
    ).toEqual([])
    const p2 = await pdf.getPage(2)
    const runs = await readRuns(
      p2 as unknown as PageLike,
      resolveGeom({ mediaBox: p2.view, rotate: 0, userUnit: 1 }),
      600,
    )
    expect(runs.length).toBe(600)
    await task.destroy()
  })
})
