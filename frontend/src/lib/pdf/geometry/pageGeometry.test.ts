// @vitest-environment node
import { PDFDocument } from '@cantoo/pdf-lib'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import {
  agreesWithViewer,
  applyMatrix,
  displayToUser,
  normalizeRotation,
  pageMatrix,
  rectToDisplay,
  rectToUser,
  resolveGeom,
  userToDisplay,
  type PageGeom,
} from './pageGeometry'
import { readPageGeom } from './readGeom'
import { buildPdf, randomSpec, rng } from './testSpecs'

const close = (a: number, b: number, eps = 1e-9) =>
  Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b))

describe('page geometry', () => {
  it('normalises rotation like pdf.js', () => {
    expect([0, 90, 180, 270, -90, 450, 45, -270, 720, NaN].map(normalizeRotation)).toEqual([
      0, 90, 180, 270, 270, 90, 0, 90, 0, 0,
    ])
  })

  it('T-G1 differential vs pdf.js (2000 seeded random pages): view, rotate, userUnit, both directions', async () => {
    const seed = 12345
    const r = rng(seed)
    let checked = 0
    for (let n = 0; n < 2000; n++) {
      const spec = randomSpec(r)
      const bytes = await buildPdf(spec)
      const lib = await PDFDocument.load(bytes)
      const g = readPageGeom(lib.getPage(0))
      const task = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: true })
      const doc = await task.promise
      const page = await doc.getPage(1)
      const ctx = `seed ${seed} case ${n} ${JSON.stringify(spec)}`
      expect(
        agreesWithViewer(g, { view: page.view, rotate: page.rotate, userUnit: page.userUnit }),
        ctx,
      ).toBe(true)
      const vp = page.getViewport({ scale: 1 })
      expect(close(vp.width, g.dispW, 1e-9), ctx).toBe(true)
      expect(close(vp.height, g.dispH, 1e-9), ctx).toBe(true)
      for (let k = 0; k < 5; k++) {
        const x = g.box[0] + r() * g.w
        const y = g.box[1] + r() * g.h
        const mine = userToDisplay(g, x, y)
        const [vx, vy] = vp.convertToViewportPoint(x, y)
        expect(
          close(mine.x, vx!, 1e-9) && close(mine.y, vy!, 1e-9),
          `${ctx} pt ${x},${y}: ${mine.x},${mine.y} vs ${vx},${vy}`,
        ).toBe(true)
        const back = displayToUser(g, mine.x, mine.y)
        const [bx, by] = vp.convertToPdfPoint(vx!, vy!)
        expect(close(back.x, x, 1e-9) && close(back.y, y, 1e-9), `${ctx} roundtrip`).toBe(true)
        expect(
          close(back.x, bx!, 1e-9) && close(back.y, by!, 1e-9),
          `${ctx} vs pdf.js inverse`,
        ).toBe(true)
      }
      checked++
      await task.destroy()
    }
    expect(checked).toBe(2000)
  }, 240_000)

  it('T-G2 matrix A maps display to user space (and equals displayToUser)', () => {
    const r = rng(7)
    for (let n = 0; n < 5000; n++) {
      const s = randomSpec(r)
      const g = resolveGeom({
        mediaBox: s.media,
        cropBox: s.crop,
        rotate: s.rotate,
        userUnit: s.userUnit,
      })
      const dx = r() * g.dispW
      const dy = r() * g.dispH
      const m = applyMatrix(pageMatrix(g), dx, dy)
      const u = displayToUser(g, dx, dy)
      expect(close(m.x, u.x) && close(m.y, u.y)).toBe(true)
      const d = userToDisplay(g, u.x, u.y)
      expect(close(d.x, dx, 1e-8) && close(d.y, dy, 1e-8)).toBe(true)
    }
  })

  it('rect conversions round trip with reversed corners', () => {
    const g = resolveGeom({ mediaBox: [10, 20, 310, 420], rotate: 90 })
    const dr = rectToDisplay(g, [200, 300, 50, 60])
    expect(dr.w).toBeGreaterThan(0)
    const back = rectToUser(g, dr)
    expect(back).toEqual([50, 60, 200, 300].map((n) => expect.closeTo(n, 9)))
  })

  it('missing or invalid boxes fall back like pdf.js (Letter, MediaBox)', () => {
    const g = resolveGeom({ mediaBox: [0, 0, 0, 0], cropBox: [5, 5, 5, 5], rotate: 90 })
    expect(g.box).toEqual([0, 0, 612, 792])
    expect(g.dispW).toBe(792)
  })

  it('page size: UserUnit scales the display size', () => {
    const g = resolveGeom({ mediaBox: [0, 0, 100, 200], userUnit: 2, rotate: 270 })
    expect([g.dispW, g.dispH]).toEqual([400, 200])
  })

  it('T-G5 reading content does not matter for geometry: guard compares viewer values', () => {
    const g: PageGeom = resolveGeom({ mediaBox: [0, 0, 100, 100], rotate: 90 })
    expect(agreesWithViewer(g, { view: [0, 0, 100, 100], rotate: 90, userUnit: 1 })).toBe(true)
    expect(agreesWithViewer(g, { view: [0, 0, 100, 100], rotate: 0, userUnit: 1 })).toBe(false)
  })
})
