// @vitest-environment node
import { degrees, PDFDict, PDFDocument, PDFName, PDFNumber, StandardFonts } from '@cantoo/pdf-lib'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { PdfError } from './errors'
import { addWatermark, DEFAULT_WATERMARK, displayToUser, type WatermarkOptions } from './watermark'
import { encryptedPdf } from './testutil'

const o = (p: Partial<WatermarkOptions> = {}) => ({ ...DEFAULT_WATERMARK, ...p })
const open = (b: Uint8Array) => pdfjs.getDocument({ data: b.slice(), useSystemFonts: true }).promise

async function blank(pages = 1, rot = 0, size: [number, number] = [300, 400]) {
  const d = await PDFDocument.create()
  const f = await d.embedFont(StandardFonts.Helvetica)
  for (let i = 0; i < pages; i++) {
    const p = d.addPage(size)
    p.setRotation(degrees(rot))
    p.drawText(`page ${i + 1}`, { x: 20, y: 20, size: 10, font: f })
  }
  return d.save()
}

async function stampInfo(bytes: Uint8Array, pageNo: number, text: string) {
  const doc = await open(bytes)
  const page = await doc.getPage(pageNo)
  const vp = page.getViewport({ scale: 1 })
  const { items } = await page.getTextContent()
  const it = (items as { str: string; transform: number[]; width: number }[]).find(
    (i) => i.str === text,
  )
  if (!it) return null
  const m = pdfjs.Util.transform(vp.transform, it.transform)
  const size = Math.hypot(m[0]!, m[1]!)
  // direction of the baseline on screen, counter-clockwise from "right", y up
  const ang = (Math.atan2(-m[1]!, m[0]!) * 180) / Math.PI
  const cx = m[4]! + (it.width / 2) * (m[0]! / size) - 0 // x of the baseline middle, y-down viewport
  const cy = m[5]! + (it.width / 2) * (m[1]! / size)
  return {
    size,
    ang,
    mid: { x: cx, y: vp.height - cy },
    vw: vp.width,
    vh: vp.height,
    width: it.width,
  }
}

/** Fill-alpha values (/ca) in the ExtGState resources of the first page. */
function opacities(doc: PDFDocument): number[] {
  const out: number[] = []
  const gs = doc.getPage(0).node.Resources()?.lookup(PDFName.of('ExtGState'))
  if (gs instanceof PDFDict)
    for (const [, v] of gs.entries()) {
      const d = doc.context.lookup(v)
      if (d instanceof PDFDict) {
        const ca = d.lookup(PDFName.of('ca'))
        if (ca instanceof PDFNumber) out.push(ca.asNumber())
      }
    }
  return out
}

describe('addWatermark', () => {
  it('stamps selected pages only, keeps the original text and page count, and the stamp is real text', async () => {
    const r = await addWatermark(await blank(3), o({ spec: '2-3', text: 'CONFIDENTIAL', size: 24 }))
    expect(r.marked).toBe(2)
    expect(await stampInfo(r.bytes, 1, 'CONFIDENTIAL')).toBeNull()
    expect(await stampInfo(r.bytes, 2, 'CONFIDENTIAL')).not.toBeNull()
    expect(await stampInfo(r.bytes, 3, 'CONFIDENTIAL')).not.toBeNull()
    expect(await stampInfo(r.bytes, 1, 'page 1')).not.toBeNull()
    expect((await open(r.bytes)).numPages).toBe(3)
  })
  it.each([0, 90, 180, 270])(
    'rotation %i: for each angle the text runs at that angle on the DISPLAYED page and is centred',
    async (rot) => {
      for (const angle of [0, 45, -45] as const) {
        const r = await addWatermark(await blank(1, rot, [300, 400]), o({ angle, size: 40 }))
        const s = await stampInfo(r.bytes, 1, 'DRAFT')
        expect(s, `${rot} ${angle}`).not.toBeNull()
        const g = s!
        expect(g.size).toBeCloseTo(40, 3)
        expect(g.ang).toBeCloseTo(angle, 3)
        expect(g.mid.x).toBeCloseTo(g.vw / 2 + 0.3 * 40 * Math.sin((angle * Math.PI) / 180), 1)
        expect(g.mid.y).toBeCloseTo(g.vh / 2 - 0.3 * 40 * Math.cos((angle * Math.PI) / 180), 1)
      }
    },
  )
  it('opacity is written as the graphics-state fill alpha', async () => {
    for (const pct of [5, 25, 100]) {
      const r = await addWatermark(await blank(1), o({ opacity: pct }))
      expect(opacities(await PDFDocument.load(r.bytes))).toContain(pct / 100)
    }
  })
  it('works on pages with an offset crop box', async () => {
    const d = await PDFDocument.create()
    d.addPage([500, 600]).setCropBox(100, 50, 300, 400)
    const r = await addWatermark(await d.save(), o({ angle: 0, size: 30 }))
    const s = (await stampInfo(r.bytes, 1, 'DRAFT'))!
    expect([s.vw, s.vh]).toEqual([300, 400])
    expect(s.mid.x).toBeCloseTo(150, 1)
  })
  it('reports pages where the text is wider than the page can show', async () => {
    expect((await addWatermark(await blank(1), o({ angle: 0, size: 100 }))).tooWide).toEqual([1])
    expect((await addWatermark(await blank(1), o({ angle: 0, size: 20 }))).tooWide).toEqual([])
  })
  it('refuses characters the built-in font cannot draw, naming them', async () => {
    const e = await addWatermark(await blank(), o({ text: 'Draft 草稿 €' })).catch(
      (x: unknown) => x,
    )
    expect(e).toBeInstanceOf(PdfError)
    expect((e as Error).message).toContain('"草"')
    expect((e as Error).message).not.toContain('"€"') // the euro sign is in WinAnsi
    expect((await addWatermark(await blank(), o({ text: 'Café Ünïcode 100 €' }))).marked).toBe(1)
  })
  it('validates options, files and ranges', async () => {
    const b = await blank(2)
    for (const bad of [
      o({ text: '   ' }),
      o({ text: 'x'.repeat(61) }),
      o({ opacity: 4 }),
      o({ opacity: 101 }),
      o({ size: 7 }),
      o({ gray: 2 }),
      o({ angle: 30 as never }),
      o({ spec: '5' }),
    ])
      await expect(addWatermark(b, bad)).rejects.toThrow()
    await expect(addWatermark(await encryptedPdf(), o())).rejects.toThrow('password')
    await expect(addWatermark(new Uint8Array(), o())).rejects.toThrow('empty')
  })
  it('displayToUser maps the centre of every rotation back inside the box', () => {
    const box = { x: 10, y: 20, width: 300, height: 400 }
    for (const rot of [0, 90, 180, 270]) {
      const dw = rot % 180 ? 400 : 300
      const dh = rot % 180 ? 300 : 400
      const p = displayToUser(box, rot, dw / 2, dh / 2)
      expect(p).toEqual({ x: 160, y: 220 })
    }
  })
})
