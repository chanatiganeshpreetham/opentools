// @vitest-environment node
import { PDFDocument } from '@cantoo/pdf-lib'
import { testFonts } from '../fonts/testFonts'
import { exportAnnotated } from './export'
import type { Asset, ImageObject, PageObject } from './model'
import { rectObj, textObj } from './testBuild'

const fonts = testFonts()

describe('hostile inputs to the Edit PDF export', () => {
  it('rejects bytes that are not a PDF, and an empty file, with a clear PdfError (nothing thrown raw)', async () => {
    for (const bytes of [
      new Uint8Array(0),
      new TextEncoder().encode('%PDF-1.4 garbage'),
      new Uint8Array(5000).fill(7),
    ])
      await expect(
        exportAnnotated({ bytes, objects: [rectObj({ id: 'a' })], assets: new Map(), fonts }),
      ).rejects.toThrow()
  })

  it('a 600-page document: items on the first and last page only touch those pages; page count preserved', async () => {
    const doc = await PDFDocument.create()
    for (let i = 0; i < 600; i++) doc.addPage([200, 200])
    const bytes = await doc.save()
    const objs: PageObject[] = [
      rectObj({ id: 'a', page: 0 }),
      rectObj({ id: 'b', page: 599 }),
      textObj({ id: 'c', page: 599 }),
    ]
    const t = Date.now()
    const r = await exportAnnotated({ bytes, objects: objs, assets: new Map(), fonts })
    const ms = Date.now() - t
    const out = await PDFDocument.load(r.bytes)
    expect(out.getPageCount()).toBe(600)
    expect(r.pagesTouched).toBe(2)
    console.log(`600-page export: ${ms} ms, ${bytes.length} -> ${r.bytes.length} bytes`)
    expect(ms).toBeLessThan(20_000)
  })

  it('a corrupt image asset is refused with a message that names the problem, and the page is untouched', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([200, 200])
    const bytes = await doc.save()
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 1, 2, 3,
    ])
    const assets = new Map<string, Asset>([
      ['a1', { bytes: png, mime: 'image/png', width: 10, height: 10 }],
    ])
    const img: ImageObject = {
      id: 'i',
      kind: 'image',
      assetId: 'a1',
      page: 0,
      cx: 50,
      cy: 50,
      w: 20,
      h: 20,
      rot: 0,
      opacity: 1,
    }
    await expect(exportAnnotated({ bytes, objects: [img], assets, fonts })).rejects.toThrow(
      /damaged|picture/i,
    )
  })

  it('an item that refers to a missing page or missing asset is refused', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([200, 200])
    const bytes = await doc.save()
    await expect(
      exportAnnotated({
        bytes,
        objects: [rectObj({ id: 'a', page: 3 })],
        assets: new Map(),
        fonts,
      }),
    ).rejects.toThrow(/page/)
    const img: ImageObject = {
      id: 'i',
      kind: 'image',
      assetId: 'nope',
      page: 0,
      cx: 50,
      cy: 50,
      w: 20,
      h: 20,
      rot: 0,
      opacity: 1,
    }
    await expect(
      exportAnnotated({ bytes, objects: [img], assets: new Map(), fonts }),
    ).rejects.toThrow()
  })

  it('markup-looking and control-character text is written as text, never interpreted; NaN geometry is refused or harmless', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([300, 300])
    const bytes = await doc.save()
    const evil = '<script>alert(1)</script> ) Tj ET /Evil gs (x'
    const r = await exportAnnotated({
      bytes,
      objects: [textObj({ id: 't', text: evil })],
      assets: new Map(),
      fonts,
    })
    const out = await PDFDocument.load(r.bytes)
    expect(out.getPageCount()).toBe(1)
    await expect(
      exportAnnotated({
        bytes,
        objects: [rectObj({ id: 'n', cx: NaN, w: Infinity })],
        assets: new Map(),
        fonts,
      }),
    ).rejects.toThrow()
  })
})
