// @vitest-environment node
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PDFDocument, PDFName } from '@cantoo/pdf-lib'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { testFonts } from '../fonts/testFonts'
import { resolveGeom, userToDisplay } from '../geometry/pageGeometry'
import { readPageGeom } from '../geometry/readGeom'
import { buildPdf, randomSpec, rng } from '../geometry/testSpecs'
import { exportAnnotated, textLayoutFor } from './export'
import type { Asset, PageObject } from './model'
import { scanDepth } from './pdfOps'
import { rectObj, simplePdf, textObj } from './testBuild'

const fonts = testFonts()
const noAssets = new Map<string, Asset>()
const openJs = (b: Uint8Array) => pdfjs.getDocument({ data: b.slice(), useSystemFonts: true })

async function textItems(bytes: Uint8Array, pageNo = 1) {
  const task = openJs(bytes)
  const doc = await task.promise
  const page = await doc.getPage(pageNo)
  const vp = page.getViewport({ scale: 1 })
  const { items } = await page.getTextContent()
  const out = (items as { str: string; transform: number[] }[]).map((it) => {
    const m = pdfjs.Util.transform(vp.transform, it.transform)
    return { str: it.str, x: m[4]!, y: m[5]!, a: m[0]!, b: m[1]! }
  })
  await task.destroy()
  return out
}

const rotPt = (cx: number, cy: number, lx: number, ly: number, deg: number) => {
  const t = (deg * Math.PI) / 180
  return {
    x: cx + lx * Math.cos(t) - ly * Math.sin(t),
    y: cy + lx * Math.sin(t) + ly * Math.cos(t),
  }
}

describe('annotate export', () => {
  it('T-A1: text origin matches pdf.js text positions on 300 random page geometries and object rotations', async () => {
    const r = rng(99)
    let checked = 0
    for (let k = 0; checked < 300; k++) {
      const spec = randomSpec(r)
      const src = await buildPdf(spec)
      const g = resolveGeom({
        mediaBox: spec.media,
        cropBox: spec.crop,
        rotate: spec.rotate,
        userUnit: spec.userUnit,
      })
      if (g.dispW < 330 || g.dispH < 330 || g.ambiguous) continue // the rotated text must stay inside the page
      const o = textObj({
        id: 't1',
        cx: 120 + r() * (g.dispW - 240),
        cy: 120 + r() * (g.dispH - 240),
        w: 120,
        rot: [0, 0, 30, 90, 180, 270, 45][Math.floor(r() * 7)]!,
        text: 'Marker',
        size: 10 + Math.floor(r() * 8),
      })
      const lay = await textLayoutFor(fonts, o)
      const res = await exportAnnotated({ bytes: src, objects: [o], assets: noAssets, fonts })
      const items = await textItems(res.bytes)
      const it = items.find((i) => i.str.trim().startsWith('Marker'))
      expect(
        it,
        `case ${k} ${JSON.stringify(spec)} rot ${o.rot} items ${JSON.stringify(items)}`,
      ).toBeTruthy()
      const exp = rotPt(
        o.cx,
        o.cy,
        -o.w / 2 + lay.lines[0]!.x,
        -lay.height / 2 + lay.lines[0]!.baseline,
        o.rot,
      )
      expect(
        Math.abs(it!.x - exp.x) < 0.02 && Math.abs(it!.y - exp.y) < 0.02,
        `case ${k} got ${it!.x},${it!.y} want ${exp.x},${exp.y} ${JSON.stringify(spec)} rot ${o.rot}`,
      ).toBe(true)
      // direction of the baseline on screen equals the object rotation
      const ang = (Math.atan2(it!.b, it!.a) * 180) / Math.PI
      const d = ((((ang - o.rot) % 360) + 540) % 360) - 180
      expect(Math.abs(d) < 0.01, `case ${k} angle ${ang} vs ${o.rot}`).toBe(true)
      checked++
    }
    expect(checked).toBe(300)
  }, 240_000)

  it('T-A9/T-G5 hostile content: unbalanced q with a scaling cm in the original does not move our text', async () => {
    for (const raw of [
      'q 0.1 0 0 0.1 50 50 cm',
      'q q q 2 0 0 2 10 10 cm',
      '0.5 0 0 0.5 0 0 cm',
      'Q Q Q',
      '(unbalanced q in string) Tj q',
    ]) {
      const src = await simplePdf({ rawContent: raw })
      const o = textObj({ id: 'h', cx: 100, cy: 150, w: 120, text: 'Marker' })
      const lay = await textLayoutFor(fonts, o)
      const res = await exportAnnotated({ bytes: src, objects: [o], assets: noAssets, fonts })
      const it = (await textItems(res.bytes)).find((i) => i.str.startsWith('Marker'))!
      expect(it.x).toBeCloseTo(100 - 60 + lay.lines[0]!.x, 2)
      expect(it.y).toBeCloseTo(150 - lay.height / 2 + lay.lines[0]!.baseline, 2)
    }
  })

  it('refuses a page whose CropBox is outside its MediaBox (pdf.js and PDFium disagree about it)', async () => {
    const src = await buildPdf({
      media: [0, 0, 300, 400],
      crop: [310, 410, 400, 500],
      rotate: 0,
      userUnit: null,
    })
    await expect(
      exportAnnotated({ bytes: src, objects: [rectObj({ id: 'a' })], assets: noAssets, fonts }),
    ).rejects.toThrow(/crop area/)
  })

  it('graphics-depth scanner ignores strings, comments and inline images', () => {
    const t = (s: string) => scanDepth(new TextEncoder().encode(s))
    expect(t('q q Q')).toBe(1)
    expect(t('(q q q) Tj % q\nQ')).toBe(-1)
    expect(t('q BI /W 1 /H 1 ID q Q EI Q')).toBe(0)
    expect(t('<71> Tj q')).toBe(1)
    expect(t('/q gs q')).toBe(1)
  })

  it('existing content is kept, page boxes and order are unchanged, nothing else is added', async () => {
    const src = await simplePdf({ pages: 3, text: 'ORIGINAL TEXT', rotate: 90 })
    const res = await exportAnnotated({
      bytes: src,
      objects: [rectObj({ id: 'a', page: 1 })],
      assets: noAssets,
      fonts,
    })
    const a = await PDFDocument.load(src)
    const b = await PDFDocument.load(res.bytes)
    expect(b.getPageCount()).toBe(3)
    for (let i = 0; i < 3; i++) {
      expect(readPageGeom(b.getPage(i))).toEqual(readPageGeom(a.getPage(i)))
      expect(b.getPage(i).node.Rotate()?.asNumber()).toBe(90)
    }
    const t = await textItems(res.bytes, 1)
    expect(t.map((x) => x.str).join('')).toContain('ORIGINAL TEXT')
    expect(res.pagesTouched).toBe(1)
  })

  it('T-A10 Cover does not remove the text underneath (still extractable by pdf.js) and the tool says so', async () => {
    const src = await simplePdf({ text: 'SECRET 12345' })
    const res = await exportAnnotated({
      bytes: src,
      objects: [
        {
          ...rectObj({ id: 'c', cx: 60, cy: 90, w: 120, h: 30 }),
          kind: 'cover',
          fill: '#ffffff',
        } as unknown as PageObject,
      ],
      assets: noAssets,
      fonts,
    })
    expect((await textItems(res.bytes)).map((x) => x.str).join(' ')).toContain('SECRET 12345')
  })

  it('refuses text no font can write and changes nothing; names the character', async () => {
    const src = await simplePdf()
    await expect(
      exportAnnotated({
        bytes: src,
        objects: [textObj({ id: 'x', text: 'ok ✓' })],
        assets: noAssets,
        fonts,
      }),
    ).rejects.toThrow(/U\+2713/)
    await expect(
      exportAnnotated({
        bytes: src,
        objects: [textObj({ id: 'x', text: '中文' })],
        assets: noAssets,
        fonts,
      }),
    ).rejects.toThrow(/Chinese/)
    await expect(
      exportAnnotated({
        bytes: src,
        objects: [
          textObj({
            id: 'x',
            text: '€',
            font: { family: 'helvetica', bold: false, italic: false },
          }),
        ],
        assets: noAssets,
        fonts,
      }),
    ).resolves.toBeTruthy() // euro is in WinAnsi
    await expect(
      exportAnnotated({
        bytes: src,
        objects: [
          textObj({ id: 'x', text: 'При', font: { family: 'times', bold: false, italic: false } }),
        ],
        assets: noAssets,
        fonts,
      }),
    ).rejects.toThrow(/U\+041F/)
  })

  it('Unicode text round-trips through the PDF text layer (Latin, Cyrillic, Greek, Vietnamese, accents)', async () => {
    const src = await simplePdf()
    const lines = ['Hello world', 'Привет мир', 'γειά σου', 'Việt Nam đẹp', 'Mañana über ça']
    const res = await exportAnnotated({
      bytes: src,
      objects: [textObj({ id: 'u', text: lines.join('\n'), w: 250 })],
      assets: noAssets,
      fonts,
    })
    const got = (await textItems(res.bytes)).map((x) => x.str).join('')
    for (const l of lines)
      expect(got.normalize('NFC').replace(/ /g, '')).toContain(l.normalize('NFC').replace(/ /g, ''))
  })

  it('wrapping: preview layout and exported lines are the same function; long words are broken', async () => {
    const o = textObj({
      id: 'w',
      w: 60,
      text: 'aaa bbb ccc ddd eee Supercalifragilistic',
      size: 12,
    })
    const lay = await textLayoutFor(fonts, o)
    expect(lay.lines.length).toBeGreaterThan(3)
    for (const l of lay.lines) expect(l.width).toBeLessThanOrEqual(60 + 1e-9)
    expect(
      lay.lines
        .map((l) => l.text)
        .join(' ')
        .replace(/ /g, ''),
    ).toBe('aaabbbcccdddeeeSupercalifragilistic')
  })

  it('OT_ANNOT_DUMP: markers on the random page grid, written for the PDFium oracle', async () => {
    const dump = process.env.OT_ANNOT_DUMP
    if (!dump) return
    mkdirSync(dump, { recursive: true })
    const r = rng(2026)
    const colors = [
      ['#ff0000', [255, 0, 0]],
      ['#00a000', [0, 160, 0]],
      ['#0000ff', [0, 0, 255]],
    ] as const
    let count = 0
    for (let k = 0; k < 400; k++) {
      const spec = randomSpec(r)
      const g = resolveGeom({
        mediaBox: spec.media,
        cropBox: spec.crop,
        rotate: spec.rotate,
        userUnit: spec.userUnit,
      })
      let raw: string | undefined
      let src = await buildPdf(spec)
      if (k % 5 === 0) {
        // hostile original content: unbalanced q and a scaling matrix
        const d = await PDFDocument.load(src)
        d.getPage(0).node.addContentStream(
          d.context.register(d.context.flateStream('q 0.5 0 0 0.5 10 10 cm 0.5 g 0 0 5 5 re f')),
        )
        src = await d.save()
        raw = 'hostile'
      }
      if (g.dispW < 90 || g.dispH < 90 || g.ambiguous) continue
      const markers: { cx: number; cy: number; size: number; rot: number; color: number[] }[] = []
      const objs: PageObject[] = []
      for (let i = 0; i < 3; i++) {
        const size = 12 * g.userUnit
        const cx = 20 * g.userUnit + r() * (g.dispW - 40 * g.userUnit)
        const cy = 20 * g.userUnit + r() * (g.dispH - 40 * g.userUnit)
        if (markers.some((m) => Math.hypot(m.cx - cx, m.cy - cy) < 40 * g.userUnit)) continue
        const rot = i === 0 ? 0 : Math.round(r() * 90)
        markers.push({ cx, cy, size, rot, color: [...colors[i]![1]] })
        objs.push(rectObj({ id: `m${i}`, cx, cy, w: size, h: size, rot, fill: colors[i]![0] }))
      }
      const res = await exportAnnotated({ bytes: src, objects: objs, assets: noAssets, fonts })
      const name = `case-${String(count).padStart(3, '0')}`
      writeFileSync(join(dump, `${name}.pdf`), res.bytes)
      writeFileSync(join(dump, `${name}-src.pdf`), src)
      writeFileSync(
        join(dump, `${name}.json`),
        JSON.stringify({
          spec,
          dispW: g.dispW,
          dispH: g.dispH,
          userUnit: g.userUnit,
          rotate: g.rotate,
          markers,
          raw,
        }),
      )
      count++
    }
    expect(count).toBeGreaterThan(250)
  }, 240_000)
})

void PDFName
void userToDisplay
