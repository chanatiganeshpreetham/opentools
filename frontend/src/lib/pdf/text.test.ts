// @vitest-environment node
import { degrees, PDFDocument, StandardFonts } from '@cantoo/pdf-lib'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { PdfError } from './errors'
import { assemblePageText, extractText, looksGarbled } from './extractText'
import {
  addPageNumbers,
  DEFAULT_PAGE_NUMBER_OPTIONS,
  labelFor,
  placeText,
  type PageNumberOptions,
} from './pageNumbers'
import { encryptedPdf } from './testutil'

async function pdfWith(pages: (string[] | null)[], size: [number, number] = [300, 400]) {
  const d = await PDFDocument.create()
  const font = await d.embedFont(StandardFonts.Helvetica)
  for (const lines of pages) {
    const p = d.addPage(size)
    lines?.forEach((l, i) => p.drawText(l, { x: 40, y: size[1] - 60 - i * 20, size: 12, font }))
  }
  return d.save()
}

const open = (bytes: Uint8Array) =>
  pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: true }).promise
const opts = { spec: '', markers: false }

describe('assemblePageText', () => {
  it('joins items, breaks lines at hasEOL, ignores non-text items, trims trailing whitespace', () => {
    expect(
      assemblePageText([
        { str: 'Hello ', hasEOL: false },
        { str: 'world', hasEOL: true },
        { type: 'beginMarkedContent' },
        { str: 'next   ', hasEOL: true },
        { str: '', hasEOL: true },
      ]),
    ).toBe('Hello world\nnext')
    expect(assemblePageText([])).toBe('')
    expect(assemblePageText([{ str: 5 }, null as never])).toBe('')
  })
})

describe('looksGarbled', () => {
  it('flags text that is mostly private-use or replacement characters only', () => {
    expect(looksGarbled(' ab')).toBe(true)
    expect(looksGarbled('������')).toBe(true)
    expect(looksGarbled('Normal text with one � only')).toBe(false)
    expect(looksGarbled('日本語のテキスト')).toBe(false)
    expect(looksGarbled('ab')).toBe(false)
    expect(looksGarbled('')).toBe(false)
  })
})

describe('extractText (real PDFs written by pdf-lib, read by pdf.js)', () => {
  it('returns each page text in order with line breaks', async () => {
    const bytes = await pdfWith([['Alpha one', 'Alpha two'], ['Beta'], ['Gamma é ü']])
    const r = await extractText(await open(bytes), opts)
    expect(r.pages.map((p) => p.text)).toEqual(['Alpha one\nAlpha two', 'Beta', 'Gamma é ü'])
    expect(r.text).toBe('Alpha one\nAlpha two\n\nBeta\n\nGamma é ü')
    expect(r.status).toBe('ok')
    expect(r.warnings).toEqual([])
  })
  it('page markers and page selection use real page numbers, in the order given', async () => {
    const bytes = await pdfWith([['one'], ['two'], ['three'], ['four']])
    const r = await extractText(await open(bytes), { spec: '3,1', markers: true })
    expect(r.text).toBe('--- Page 3 ---\nthree\n\n--- Page 1 ---\none')
    await expect(extractText(await open(bytes), { spec: '9', markers: false })).rejects.toThrow(
      PdfError,
    )
  })
  it('reports blank pages as possibly scanned, and an all-blank PDF as having no text', async () => {
    const some = await extractText(
      await open(await pdfWith([['text'], null, ['more'], null])),
      opts,
    )
    expect(some.emptyPages).toEqual([2, 4])
    expect(some.status).toBe('ok')
    expect(some.warnings[0]).toBe('Pages 2, 4 have no selectable text and may be scanned images.')
    const none = await extractText(await open(await pdfWith([null, null])), opts)
    expect(none.status).toBe('no-text')
    expect(none.text.trim()).toBe('')
    expect(none.warnings[0]).toContain('no OCR')
    const one = await extractText(await open(await pdfWith([['x'], null])), opts)
    expect(one.warnings[0]).toBe('Page 2 has no selectable text and may be scanned images.')
  })
  it('cancels when the signal is aborted and reports progress', async () => {
    const bytes = await pdfWith([['a'], ['b'], ['c']])
    const seen: number[] = []
    await extractText(await open(bytes), { ...opts, onProgress: (d) => seen.push(d) })
    expect(seen).toEqual([1, 2, 3])
    const ac = new AbortController()
    ac.abort()
    await expect(extractText(await open(bytes), { ...opts, signal: ac.signal })).rejects.toThrow(
      'Cancelled',
    )
  })
  it('text that contains markup or control-looking content is returned verbatim', async () => {
    const bytes = await pdfWith([['<script>alert(1)</script> =SUM(A1) {{x}}']])
    expect((await extractText(await open(bytes), opts)).text).toBe(
      '<script>alert(1)</script> =SUM(A1) {{x}}',
    )
  })
})

describe('labelFor', () => {
  it('formats', () => {
    expect(labelFor('n', 3, 9)).toBe('3')
    expect(labelFor('page-n', 3, 9)).toBe('Page 3')
    expect(labelFor('n-of-total', 3, 9)).toBe('3 of 9')
    expect(labelFor('page-n-of-total', 3, 9)).toBe('Page 3 of 9')
  })
})

/** Where pdf.js says the first text item starts, in DISPLAYED coordinates (origin bottom-left, y up). */
async function displayedStart(bytes: Uint8Array, pageNo: number, find: (s: string) => boolean) {
  const doc = await open(bytes)
  const page = await doc.getPage(pageNo)
  const vp = page.getViewport({ scale: 1 })
  const { items } = await page.getTextContent()
  for (const it of items as { str: string; transform: number[]; width: number }[]) {
    if (!find(it.str)) continue
    const m = pdfjs.Util.transform(vp.transform, it.transform)
    return {
      str: it.str,
      x: m[4]!,
      y: vp.height - m[5]!,
      vw: vp.width,
      vh: vp.height,
      a: m[0]!,
      b: m[1]!,
    }
  }
  return null
}

describe('addPageNumbers', () => {
  const o = (p: Partial<PageNumberOptions> = {}) => ({ ...DEFAULT_PAGE_NUMBER_OPTIONS, ...p })

  it('numbers every page; text, page count and page sizes are unchanged', async () => {
    const src = await pdfWith([['first'], ['second'], ['third']])
    const r = await addPageNumbers(src, o())
    expect(r).toMatchObject({ numbered: 3, first: 1, last: 3 })
    const doc = await open(r.bytes)
    expect(doc.numPages).toBe(3)
    const texts = await extractText(doc, opts)
    expect(texts.pages.map((p) => p.text.replace(/\n/g, ' '))).toEqual([
      'first 1',
      'second 2',
      'third 3',
    ])
    const out = await PDFDocument.load(r.bytes)
    expect(out.getPages().map((p) => [p.getWidth(), p.getHeight()])).toEqual([
      [300, 400],
      [300, 400],
      [300, 400],
    ])
  })
  it('start number, page selection and "Page N of M" count only the numbered pages', async () => {
    const src = await pdfWith([['cover'], ['a'], ['b'], ['c']])
    const r = await addPageNumbers(src, o({ spec: '2-', startAt: 5, format: 'page-n-of-total' }))
    expect(r).toMatchObject({ numbered: 3, first: 5, last: 7 })
    const t = await extractText(await open(r.bytes), opts)
    expect(t.pages.map((p) => p.text.replace(/\n/g, ' '))).toEqual([
      'cover',
      'a Page 5 of 7',
      'b Page 6 of 7',
      'c Page 7 of 7',
    ])
  })
  it.each([0, 90, 180, 270] as const)(
    'rotation %i: the number is upright and at the requested corner in the DISPLAYED page',
    async (rot) => {
      for (const v of ['bottom', 'top'] as const)
        for (const h of ['left', 'center', 'right'] as const) {
          const d = await PDFDocument.create()
          const p = d.addPage([300, 400])
          p.setRotation(degrees(rot))
          const size = 12
          const margin = 30
          const r = await addPageNumbers(
            await d.save(),
            o({ vertical: v, horizontal: h, size, margin }),
          )
          const got = await displayedStart(r.bytes, 1, (s) => s === '1')
          expect(got, `${rot} ${v} ${h}`).not.toBeNull()
          const g = got!
          const dw = rot % 180 ? 400 : 300
          const dh = rot % 180 ? 300 : 400
          expect([g.vw, g.vh]).toEqual([dw, dh])
          // upright: text baseline runs left to right on screen (a > 0, b = 0 in display space)
          expect(g.a).toBeGreaterThan(0)
          expect(Math.abs(g.b)).toBeLessThan(1e-6)
          const w = await (async () => {
            const dd = await PDFDocument.create()
            const f = await dd.embedFont(StandardFonts.Helvetica)
            return f.widthOfTextAtSize('1', size)
          })()
          const ex = h === 'left' ? margin : h === 'right' ? dw - margin - w : (dw - w) / 2
          const ey = v === 'bottom' ? margin : dh - margin - size * 0.72
          expect(g.x).toBeCloseTo(ex, 1)
          expect(g.y).toBeCloseTo(ey, 1)
        }
    },
  )
  it('uses the crop box when it is offset (origin not at 0,0)', async () => {
    const d = await PDFDocument.create()
    const p = d.addPage([500, 600])
    p.setCropBox(100, 50, 300, 400)
    const r = await addPageNumbers(await d.save(), o({ margin: 20, size: 10 }))
    const g = (await displayedStart(r.bytes, 1, (s) => s === '1'))!
    expect([g.vw, g.vh]).toEqual([300, 400])
    expect(g.y).toBeCloseTo(20, 1)
    expect(g.x).toBeGreaterThan(100)
    expect(g.x).toBeLessThan(200)
  })
  it('placeText maps display to user space consistently for all rotations (round trip)', () => {
    const box = { x: 10, y: 20, width: 300, height: 400 }
    for (const rot of [0, 90, 180, 270, -90, 450]) {
      const p = placeText(
        box,
        rot,
        { vertical: 'bottom', horizontal: 'left', margin: 30, size: 10 },
        5,
      )
      expect(p.display).toEqual({ x: 30, y: 30 })
      expect(p.user.x).toBeGreaterThanOrEqual(box.x)
      expect(p.user.x).toBeLessThanOrEqual(box.x + box.width)
      expect(p.user.y).toBeGreaterThanOrEqual(box.y)
      expect(p.user.y).toBeLessThanOrEqual(box.y + box.height)
    }
  })
  it('rejects invalid options, encrypted, empty and damaged input with PdfError', async () => {
    const src = await pdfWith([['x']])
    for (const bad of [
      o({ startAt: -1 }),
      o({ startAt: 1.5 }),
      o({ startAt: 1_000_000 }),
      o({ size: 3 }),
      o({ size: Number.NaN }),
      o({ margin: -5 }),
      o({ spec: '5' }),
      o({ spec: 'abc' }),
    ])
      await expect(addPageNumbers(src, bad)).rejects.toThrow(PdfError)
    await expect(addPageNumbers(await encryptedPdf(), o())).rejects.toThrow('password')
    await expect(addPageNumbers(new Uint8Array(), o())).rejects.toThrow('empty')
    await expect(addPageNumbers(new TextEncoder().encode('%PDF-1.4 junk'), o())).rejects.toThrow(
      PdfError,
    )
  })
  it('numbers a 300-page document and every label is correct', async () => {
    const d = await PDFDocument.create()
    for (let i = 0; i < 300; i++) d.addPage([200, 200])
    const r = await addPageNumbers(await d.save(), o({ format: 'n-of-total' }))
    const doc = await open(r.bytes)
    for (const i of [1, 2, 99, 100, 299, 300]) {
      const t = await (await doc.getPage(i)).getTextContent()
      expect(assemblePageText(t.items)).toBe(`${i} of 300`)
    }
  })
})

describe('cross-check data for pypdf and an image-only PDF', () => {
  it('an image-only PDF (a real embedded PNG, no text objects) is reported as having no text', async () => {
    const { makePng } = await import('./testutil')
    const d = await PDFDocument.create()
    const img = await d.embedPng(makePng(40, 40))
    for (let i = 0; i < 2; i++) {
      const p = d.addPage([200, 200])
      p.drawImage(img, { x: 20, y: 20, width: 160, height: 160 })
    }
    const r = await extractText(await open(await d.save()), opts)
    expect(r.status).toBe('no-text')
    expect(r.emptyPages).toEqual([1, 2])
  })

  it('writes PDFs and our extracted text for scripts/verify_pdf_text_with_pypdf.py when OT_PDF_DUMP is set', async () => {
    const dir = process.env.OT_PDF_DUMP
    if (!dir) return
    const { mkdirSync, writeFileSync } = await import('node:fs')
    mkdirSync(dir, { recursive: true })
    const cases: Record<string, Uint8Array> = {
      plain: await pdfWith([
        ['Alpha one', 'Alpha two', 'numbers 1234 5678'],
        ['Beta page'],
        ['Gamma é ü ñ ß'],
      ]),
      blank_between: await pdfWith([['first'], null, ['third']]),
      long: await pdfWith([
        Array.from({ length: 15 }, (_, i) => `Line number ${i + 1} of the long page`),
      ]),
      symbols: await pdfWith([['a-b c_d e/f (g) [h] 50% $9.99 #tag @x']]),
    }
    const numbered = await addPageNumbers(cases.plain!, {
      ...DEFAULT_PAGE_NUMBER_OPTIONS,
      format: 'page-n-of-total',
    })
    cases.numbered = numbered.bytes
    const rot = await PDFDocument.create()
    const f = await rot.embedFont(StandardFonts.Helvetica)
    const p = rot.addPage([300, 400])
    p.drawText('Rotated page text', { x: 40, y: 340, size: 12, font: f })
    p.setRotation(degrees(90))
    cases.rotated = await rot.save()
    const ours: Record<string, string[]> = {}
    for (const [name, bytes] of Object.entries(cases)) {
      writeFileSync(`${dir}/${name}.pdf`, bytes)
      ours[name] = (await extractText(await open(bytes), opts)).pages.map((pg) => pg.text)
    }
    writeFileSync(`${dir}/ours.json`, JSON.stringify(ours))
  })
})
