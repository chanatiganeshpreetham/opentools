// @vitest-environment node
import { PDFDict, PDFDocument, PDFName } from '@cantoo/pdf-lib'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PdfError } from './errors'
import {
  createOrganizeState,
  exportOrganized,
  organizeReducer,
  readPageDims,
  type OrganizeAction,
  type OrganizeState,
  type PageItem,
} from './organize'
import {
  hasCrop,
  heightOf,
  labelOf,
  makeFormAcrossPages,
  makeLabelled,
  rotateOf,
  widthOf,
} from './organize.fixtures'
import { encryptedPdf } from './testutil'

const run = (s: OrganizeState, ...as: OrganizeAction[]) => as.reduce(organizeReducer, s)
const code = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    return e instanceof PdfError ? e.code : 'other'
  }
  return 'none'
}

async function load(files: Record<string, Uint8Array>, n: Record<string, number>) {
  const sources = Object.entries(files).map(([id, bytes]) => ({ id, bytes }))
  let s = createOrganizeState()
  for (const [id, bytes] of Object.entries(files))
    s = run(s, { type: 'addFile', fileId: id, pages: await readPageDims(bytes) })
  expect(s.items.length).toBe(Object.values(n).reduce((a, b) => a + b, 0))
  return { sources, s }
}

function strayPages(doc: PDFDocument): number {
  const inTree = new Set(doc.getPages().map((p) => p.ref.tag))
  let stray = 0
  for (const [ref, obj] of doc.context.enumerateIndirectObjects())
    if (
      obj instanceof PDFDict &&
      obj.get(PDFName.of('Type')) === PDFName.of('Page') &&
      !inTree.has(ref.tag)
    )
      stray++
  return stray
}

const pdfjsLabels = async (bytes: Uint8Array) => {
  const task = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: true })
  const doc = await task.promise
  const out: string[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const t = await (await doc.getPage(i)).getTextContent()
    out.push(t.items.map((x) => ('str' in x ? x.str : '')).join(''))
  }
  await task.destroy()
  return out
}

describe('readPageDims', () => {
  it('reports the displayed size: CropBox if present, /Rotate applied', async () => {
    const dims = await readPageDims(await makeLabelled(0, 8))
    for (const [p, d] of dims.entries()) {
      const w = widthOf(0, p) - (hasCrop(p) ? 20 : 0)
      const h = heightOf(0, p) - (hasCrop(p) ? 20 : 0)
      const swap = rotateOf(0, p) % 180 === 90
      expect(d, `page ${p}`).toEqual(swap ? { width: h, height: w } : { width: w, height: h })
    }
  })
})

describe('exportOrganized', () => {
  it('identity export keeps size, CropBox, rotation and page count', async () => {
    const { sources, s } = await load({ a: await makeLabelled(0, 7) }, { a: 7 })
    const out = await PDFDocument.load(await exportOrganized(sources, s.items))
    expect(out.getPageCount()).toBe(7)
    out.getPages().forEach((p, i) => {
      expect(p.getMediaBox().width).toBe(widthOf(0, i))
      expect(p.getMediaBox().height).toBe(heightOf(0, i))
      expect(p.getRotation().angle).toBe(rotateOf(0, i))
      if (hasCrop(i))
        expect(p.getCropBox()).toMatchObject({ x: 10, y: 10, width: widthOf(0, i) - 20 })
    })
  })

  it('applies order, extra rotation (added to /Rotate), delete, duplicate and blank; labels follow', async () => {
    const { sources, s: s0 } = await load(
      { a: await makeLabelled(0, 5), b: await makeLabelled(1, 4, { links: true }) },
      { a: 5, b: 4 },
    )
    const v = s0.items.map((i) => i.id)
    const s = run(
      s0,
      { type: 'moveTo', ids: [v[7]!], index: 0 }, // b3 to the front
      { type: 'rotate', ids: [v[1]!], turns: 90 },
      { type: 'rotate', ids: [v[2]!], turns: -90 },
      { type: 'delete', ids: [v[0]!] },
      { type: 'duplicate', ids: [v[4]!] },
      { type: 'insertBlank', afterId: v[1]! },
    )
    const bytes = await exportOrganized(sources, s.items)
    const out = await PDFDocument.load(bytes)
    expect(out.getPageCount()).toBe(s.items.length)
    const labels = await pdfjsLabels(bytes)
    const expectLabels = s.items.map((i) =>
      i.blank ? '' : labelOf(i.sourceFileId === 'a' ? 0 : 1, i.sourcePageIndex),
    )
    expect(labels).toEqual(expectLabels)
    s.items.forEach((it, k) => {
      const page = out.getPage(k)
      if (it.blank) {
        expect(page.getMediaBox()).toMatchObject({ width: it.width, height: it.height })
        expect(page.getRotation().angle).toBe(0)
        return
      }
      const f = it.sourceFileId === 'a' ? 0 : 1
      expect(page.getRotation().angle).toBe(
        (rotateOf(f, it.sourcePageIndex) + it.rotationDelta) % 360,
      )
      expect(page.getMediaBox().width).toBe(widthOf(f, it.sourcePageIndex))
    })
  })

  it('a duplicated page rotates independently of its original', async () => {
    const { sources, s: s0 } = await load({ a: await makeLabelled(0, 2) }, { a: 2 })
    const s = run(s0, { type: 'duplicate', ids: [s0.items[0]!.id] })
    const s2 = run(s, { type: 'rotate', ids: [s.items[1]!.id], turns: 180 })
    const out = await PDFDocument.load(await exportOrganized(sources, s2.items))
    expect(out.getPages().map((p) => p.getRotation().angle)).toEqual([0, 180, 90])
  })

  it('a rotation inherited from the Pages node is kept and added to', async () => {
    const src = await makeLabelled(0, 3, { inheritRotate: true })
    expect((await PDFDocument.load(src)).getPage(0).getRotation().angle).toBe(90)
    const { sources, s: s0 } = await load({ a: src }, { a: 3 })
    const s = run(s0, { type: 'rotate', ids: [s0.items[1]!.id], turns: 90 })
    const out = await PDFDocument.load(await exportOrganized(sources, s.items))
    expect(out.getPages().map((p) => p.getRotation().angle)).toEqual([90, 180, 90])
  })

  it('blank page next to a rotated page has the size shown in the grid', async () => {
    const { sources, s: s0 } = await load({ a: await makeLabelled(0, 3) }, { a: 3 })
    const target = s0.items[1]! // own /Rotate 90, so shown as height x width
    const s = run(
      s0,
      { type: 'rotate', ids: [target.id], turns: 90 }, // shown as 180: width x height again
      { type: 'insertBlank', afterId: target.id },
    )
    const out = await PDFDocument.load(await exportOrganized(sources, s.items))
    expect(out.getPage(2).getMediaBox()).toMatchObject({
      width: target.height,
      height: target.width,
    })
  })

  it('keeps links to websites, drops links to other pages, and leaves no stray pages', async () => {
    const { sources, s } = await load({ a: await makeLabelled(0, 4, { links: true }) }, { a: 4 })
    const out = await PDFDocument.load(await exportOrganized(sources, [s.items[3]!, s.items[1]!]))
    expect(strayPages(out)).toBe(0)
    const kinds = out.getPages().map((p) => {
      const an = p.node.Annots()
      const subs: string[] = []
      an?.asArray().forEach((r, i) => {
        const d = an.lookup(i, PDFDict)
        subs.push(d.has(PDFName.of('Dest')) ? 'internal' : 'web')
        void r
      })
      return subs
    })
    expect(kinds).toEqual([['web'], ['web']]) // page 1 had an internal link as well; it is gone
  })

  it('copying one page of a form that spans pages does not carry the other pages along', async () => {
    const src = await makeFormAcrossPages(6)
    const { sources, s } = await load({ a: src }, { a: 6 })
    const out = await exportOrganized(sources, [s.items[0]!])
    const doc = await PDFDocument.load(out)
    expect(doc.getPageCount()).toBe(1)
    expect(strayPages(doc)).toBe(0)
    expect(out.length).toBeLessThan(src.length)
  })

  it('output reloads, starts with %PDF- and is readable by pdf.js with the same labels', async () => {
    const { sources, s } = await load(
      { a: await makeLabelled(0, 3), b: await makeLabelled(1, 3) },
      { a: 3, b: 3 },
    )
    const rev = [...s.items].reverse()
    const bytes = await exportOrganized(sources, rev)
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
    expect(await pdfjsLabels(bytes)).toEqual(
      rev.map((i) => labelOf(i.sourceFileId === 'a' ? 0 : 1, i.sourcePageIndex)),
    )
  })

  it('rejects bad input with clear codes', async () => {
    const a = await makeLabelled(0, 2)
    const item = (over: Partial<PageItem>): PageItem => ({
      id: 'x',
      sourceFileId: 'a',
      sourcePageIndex: 0,
      rotationDelta: 0,
      width: 10,
      height: 10,
      ...over,
    })
    expect(await code(exportOrganized([{ id: 'a', bytes: a }], []))).toBe('range')
    expect(await code(exportOrganized([], [item({})]))).toBe('invalid')
    expect(
      await code(exportOrganized([{ id: 'a', bytes: a }], [item({ sourcePageIndex: 5 })])),
    ).toBe('invalid')
    expect(
      await code(exportOrganized([{ id: 'a', bytes: await encryptedPdf() }], [item({})])),
    ).toBe('encrypted')
    expect(await code(readPageDims(new Uint8Array([1, 2, 3])))).toBe('invalid')
    expect(await code(readPageDims(await encryptedPdf()))).toBe('encrypted')
  })

  it('only blanks is a valid document', async () => {
    const s = run(createOrganizeState(), { type: 'insertBlank', afterId: null })
    const out = await PDFDocument.load(await exportOrganized([], s.items))
    expect(out.getPage(0).getMediaBox()).toMatchObject({ width: 595, height: 842 })
  })
})

// ---------------------------------------------------------------------------------------------------
// Randomised organise sequences, exported. In-process checks always run; set OT_ORGANIZE_DUMP=<dir> to also
// write the sources, outputs and expectations for frontend/scripts/verify_organize_with_pypdf.py.
// ---------------------------------------------------------------------------------------------------

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('randomised organise sequences', () => {
  it('140 sequences export to the expected order, rotation, sizes and labels', async () => {
    const dump = process.env.OT_ORGANIZE_DUMP
    if (dump) mkdirSync(dump, { recursive: true })
    const srcSpec = [
      { f: 0, n: 9, o: {} },
      { f: 1, n: 7, o: { links: true } },
      { f: 2, n: 5, o: { inheritRotate: true } },
    ]
    const srcBytes: Record<string, Uint8Array> = {}
    for (const { f, n, o } of srcSpec) {
      srcBytes[`f${f}`] = await makeLabelled(f, n, o)
      if (dump) writeFileSync(join(dump, `src-${f}.pdf`), srcBytes[`f${f}`] as Uint8Array)
    }
    const sources = Object.entries(srcBytes).map(([id, bytes]) => ({ id, bytes }))
    const dims: Record<string, Awaited<ReturnType<typeof readPageDims>>> = {}
    for (const [id, b] of Object.entries(srcBytes)) dims[id] = await readPageDims(b)
    let pagesChecked = 0
    let blanks = 0
    for (let seed = 1; seed <= 140; seed++) {
      const r = rng(seed * 7919)
      const pick = <T>(xs: T[]): T => xs[Math.floor(r() * xs.length)] as T
      let s = createOrganizeState()
      const useFiles = srcSpec.filter(() => r() < 0.7)
      for (const { f } of useFiles.length ? useFiles : [srcSpec[0]!])
        s = run(s, { type: 'addFile', fileId: `f${f}`, pages: dims[`f${f}`]! })
      for (let k = 0, steps = 5 + Math.floor(r() * 25); k < steps; k++) {
        const sub = s.items.filter(() => r() < 0.3).map((i) => i.id)
        const any = s.items.length ? pick(s.items).id : 'none'
        const choice = Math.floor(r() * 9)
        const a: OrganizeAction =
          choice === 0
            ? { type: 'move', ids: sub, direction: r() < 0.5 ? -1 : 1 }
            : choice === 1
              ? { type: 'moveTo', ids: sub, index: Math.floor(r() * (s.items.length + 1)) }
              : choice === 2 || choice === 3
                ? { type: 'rotate', ids: sub, turns: pick([90, 180, -90] as const) }
                : choice === 4 && s.items.length > 3
                  ? { type: 'delete', ids: sub.slice(0, 2) }
                  : choice === 5
                    ? { type: 'duplicate', ids: sub.slice(0, 2) }
                    : choice === 6
                      ? { type: 'insertBlank', afterId: r() < 0.15 ? null : any }
                      : choice === 7
                        ? { type: 'undo' }
                        : { type: 'selectAll' }
        s = organizeReducer(s, a)
      }
      if (s.items.length === 0) continue
      const bytes = await exportOrganized(sources, s.items)
      const out = await PDFDocument.load(bytes)
      expect(out.getPageCount(), `seed ${seed}`).toBe(s.items.length)
      expect(strayPages(out), `seed ${seed} stray pages`).toBe(0)
      s.items.forEach((it, k) => {
        const p = out.getPage(k)
        if (it.blank) {
          blanks++
          expect(p.getMediaBox()).toMatchObject({ width: it.width, height: it.height })
          return
        }
        const f = Number(it.sourceFileId.slice(1))
        expect(p.getMediaBox().width, `seed ${seed} page ${k}`).toBe(widthOf(f, it.sourcePageIndex))
        const own =
          srcSpec[f]!.o && 'inheritRotate' in srcSpec[f]!.o ? 90 : rotateOf(f, it.sourcePageIndex)
        expect(p.getRotation().angle, `seed ${seed} page ${k}`).toBe((own + it.rotationDelta) % 360)
      })
      pagesChecked += s.items.length
      if (seed % 5 === 0) {
        const labels = await pdfjsLabels(bytes)
        expect(labels, `seed ${seed} pdf.js text`).toEqual(
          s.items.map((i) =>
            i.blank ? '' : labelOf(Number(i.sourceFileId.slice(1)), i.sourcePageIndex),
          ),
        )
      }
      if (dump) {
        const name = `case-${String(seed).padStart(3, '0')}`
        writeFileSync(join(dump, `${name}.pdf`), bytes)
        writeFileSync(
          join(dump, `${name}.json`),
          JSON.stringify(
            s.items.map((i) => ({
              blank: !!i.blank,
              file: i.blank ? null : Number(i.sourceFileId.slice(1)),
              page: i.sourcePageIndex,
              delta: i.rotationDelta,
              width: i.width,
              height: i.height,
            })),
          ),
        )
      }
    }
    expect(pagesChecked).toBeGreaterThan(1000)
    expect(blanks).toBeGreaterThan(10)
  }, 300_000)
})
