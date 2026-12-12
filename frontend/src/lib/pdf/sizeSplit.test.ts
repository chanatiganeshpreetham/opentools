// @vitest-environment node
import { PDFDocument, PDFName } from '@cantoo/pdf-lib'
import { cropPdf, splitBySize, toUserSpace } from './sizeSplit'
import { extractPages, loadPdf } from './ops'
import { PdfError } from './errors'
import { makePdf, widths } from './testutil'

/** Pages that differ in width and carry incompressible-ish content so sizes vary. */
async function weighty(pages: number, bytesPerPage: (i: number) => number): Promise<Uint8Array> {
  const d = await PDFDocument.create()
  for (let i = 0; i < pages; i++) {
    const p = d.addPage([100 + i, 200])
    let seed = 12345 + i
    const junk = new Uint8Array(bytesPerPage(i))
    for (let k = 0; k < junk.length; k++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      junk[k] = seed >> 16
    }
    const stream = d.context.stream(junk)
    p.node.set(PDFName.of('Junk'), d.context.register(stream))
  }
  return d.save()
}

const err = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    return e instanceof PdfError ? e.code : 'other'
  }
  return 'none'
}

describe('splitBySize', () => {
  it('every part fits, pages stay in order, none lost, and parts are maximal', async () => {
    const src = await weighty(12, (i) => 3000 + (i % 3) * 2500)
    const limit = 12000
    const { parts, oversize } = await splitBySize(src, limit)
    expect(oversize).toEqual([])
    for (const p of parts) expect(p.bytes.length).toBeLessThanOrEqual(limit)
    const all: number[] = []
    for (const p of parts) all.push(...(await widths(p.bytes)))
    expect(all).toEqual(Array.from({ length: 12 }, (_, i) => 100 + i))
    // maximal: the first page of the next part would not have fitted into this one
    const doc = await loadPdf(src)
    let start = 0
    for (let k = 0; k < parts.length - 1; k++) {
      const count = (await widths((parts[k] as { bytes: Uint8Array }).bytes)).length
      const bigger = await extractPages(
        doc,
        Array.from({ length: count + 1 }, (_, j) => start + j),
      )
      expect(bigger.length).toBeGreaterThan(limit)
      start += count
    }
    expect(parts.length).toBeGreaterThan(1)
  })
  it('one part when everything fits', async () => {
    const r = await splitBySize(await makePdf(5), 1_000_000)
    expect(r.parts).toHaveLength(1)
    expect(await widths((r.parts[0] as { bytes: Uint8Array }).bytes)).toEqual([
      100, 110, 120, 130, 140,
    ])
  })
  it('a page larger than the limit is kept alone and reported', async () => {
    const src = await weighty(4, (i) => (i === 2 ? 20000 : 1000))
    const r = await splitBySize(src, 8000)
    expect(r.oversize).toEqual([3])
    const all: number[] = []
    for (const p of r.parts) all.push(...(await widths(p.bytes)))
    expect(all).toEqual([100, 101, 102, 103])
    const third = r.parts.find((p) => p.name.includes('pages-3.pdf'))
    expect(third).toBeTruthy()
  })
  it('rejects tiny, NaN and negative limits and bad files', async () => {
    const b = await makePdf(2)
    for (const bad of [0, 100, -5, NaN, Infinity])
      expect(await err(splitBySize(b, bad))).toBe('range')
    expect(await err(splitBySize(new Uint8Array([1, 2, 3]), 5000))).toBe('invalid')
  })
})

describe('toUserSpace (hand-derived)', () => {
  const m = { top: 1, right: 2, bottom: 3, left: 4 }
  it('maps screen margins to unrotated page margins', () => {
    expect(toUserSpace(m, 0)).toEqual({ l: 4, r: 2, t: 1, b: 3 })
    expect(toUserSpace(m, 90)).toEqual({ l: 1, t: 2, r: 3, b: 4 })
    expect(toUserSpace(m, 180)).toEqual({ l: 2, r: 4, t: 3, b: 1 })
    expect(toUserSpace(m, 270)).toEqual({ l: 3, t: 4, r: 1, b: 2 })
    expect(toUserSpace(m, -90)).toEqual(toUserSpace(m, 270))
    expect(toUserSpace(m, 450)).toEqual(toUserSpace(m, 90))
  })
})

describe('cropPdf', () => {
  it('sets the CropBox, keeps the MediaBox and the page count', async () => {
    const out = await cropPdf(await makePdf(3), { top: 10, right: 20, bottom: 30, left: 40 }, 'pt')
    const d = await PDFDocument.load(out)
    expect(d.getPageCount()).toBe(3)
    const p = d.getPage(0)
    expect(p.getMediaBox()).toMatchObject({ x: 0, y: 0, width: 100, height: 200 })
    expect(p.getCropBox()).toMatchObject({ x: 40, y: 30, width: 40, height: 160 })
  })
  it('converts mm and inches exactly', async () => {
    const mm = await PDFDocument.load(
      await cropPdf(await makePdf(1), { top: 0, right: 0, bottom: 0, left: 25.4 }, 'mm'),
    )
    expect(mm.getPage(0).getCropBox().x).toBeCloseTo(72, 9)
    const inch = await PDFDocument.load(
      await cropPdf(await makePdf(1), { top: 0.5, right: 0, bottom: 0, left: 0 }, 'in'),
    )
    expect(inch.getPage(0).getCropBox().height).toBeCloseTo(164, 9)
  })
  it('respects page rotation (screen top margin on a 90 degree page cuts the user-space left)', async () => {
    const d = await PDFDocument.create()
    d.addPage([100, 200]).setRotation({ type: 'degrees', angle: 90 } as never)
    const out = await cropPdf(await d.save(), { top: 10, right: 0, bottom: 0, left: 0 }, 'pt')
    expect((await PDFDocument.load(out)).getPage(0).getCropBox()).toMatchObject({
      x: 10,
      y: 0,
      width: 90,
      height: 200,
    })
  })
  it('crops only the chosen pages and crops an already cropped page further', async () => {
    const once = await cropPdf(
      await makePdf(3),
      { top: 0, right: 0, bottom: 0, left: 10 },
      'pt',
      [1],
    )
    const twice = await cropPdf(once, { top: 0, right: 0, bottom: 0, left: 10 }, 'pt', [1])
    const d = await PDFDocument.load(twice)
    expect(d.getPage(0).getCropBox().x).toBe(0)
    expect(d.getPage(1).getCropBox()).toMatchObject({ x: 20, width: 90 })
    expect(d.getPage(2).getCropBox().x).toBe(0)
  })
  it('refuses margins that leave nothing, negative or non-numeric margins', async () => {
    const b = await makePdf(1)
    expect(await err(cropPdf(b, { top: 100, right: 0, bottom: 100, left: 0 }, 'pt'))).toBe('range')
    expect(await err(cropPdf(b, { top: -1, right: 0, bottom: 0, left: 0 }, 'pt'))).toBe('range')
    expect(await err(cropPdf(b, { top: NaN, right: 0, bottom: 0, left: 0 }, 'pt'))).toBe('range')
    expect(
      await err(cropPdf(new Uint8Array(), { top: 1, right: 1, bottom: 1, left: 1 }, 'pt')),
    ).toBe('empty')
  })
})
