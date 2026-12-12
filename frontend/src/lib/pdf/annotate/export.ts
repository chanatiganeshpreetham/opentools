/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into number arrays and DOM refs checked just above; `noUncheckedIndexedAccess` makes `!` the least noisy form in this numeric code */
import { PDFDocument, type PDFFont, type PDFPage } from '@cantoo/pdf-lib'
import { PdfError } from '../errors'
import type { FontService } from '../fonts/fontService'
import { unsupportedMessage } from '../fonts/coverage'
import { agreesWithViewer, pageMatrix, type ViewerPageInfo } from '../geometry/pageGeometry'
import { readPageGeom } from '../geometry/readGeom'
import { loadPdf } from '../ops'
import { smoothPath, type Seg } from './ink'
import { parseColor, type Asset, type ImageObject, type PageObject, type TextObject } from './model'
import { graphicsDepth, n, nums } from './pdfOps'
import { layoutText, prepareText, type Layout } from './textLayout'

export interface ExportInput {
  bytes: Uint8Array
  objects: readonly PageObject[]
  assets: ReadonlyMap<string, Asset>
  fonts: FontService
  /** What pdf.js reports for a page; export stops when it disagrees with our reading of the page. */
  viewer?: (pageIndex: number) => ViewerPageInfo | undefined
}
export interface ExportResult {
  bytes: Uint8Array
  pagesTouched: number
  objects: number
  notes: string[]
}

const rgb = (c: string) => nums(...parseColor(c))
const KAPPA = 0.5522847498

function segOps(segs: Seg[]): string {
  return segs
    .map((s) =>
      s[0] === 'M'
        ? `${nums(s[1], s[2])} m`
        : s[0] === 'L'
          ? `${nums(s[1], s[2])} l`
          : `${nums(s[1], s[2], s[3], s[4], s[5], s[6])} c`,
    )
    .join('\n')
}

/** Layout used both by the editor preview and by export: height follows the text, width is the box width. */
export async function textLayoutFor(fonts: FontService, o: TextObject): Promise<Layout> {
  const prepared = await prepareText(fonts, o.font, o.text)
  return layoutText(
    fonts,
    prepared,
    { font: o.font, size: o.size, align: o.align, lineHeight: o.lineHeight },
    o.w,
  )
}

export async function exportAnnotated(inp: ExportInput): Promise<ExportResult> {
  const doc = await loadPdf(inp.bytes)
  const notes: string[] = []
  const pageCount = doc.getPageCount()
  const byPage = new Map<number, PageObject[]>()
  for (const o of inp.objects) {
    if (!Number.isInteger(o.page) || o.page < 0 || o.page >= pageCount)
      throw new PdfError('range', 'An added item refers to a page that does not exist.')
    ;(byPage.get(o.page) ?? byPage.set(o.page, []).get(o.page)!).push(o)
  }
  for (const o of inp.objects)
    if (![o.cx, o.cy, o.w, o.h, o.rot, o.opacity].every(Number.isFinite))
      throw new PdfError(
        'invalid',
        'An added item has an invalid position or size. Remove it and add it again.',
      )
  // 1) validate everything before changing anything: text coverage, images, page agreement with the viewer
  const layouts = new Map<string, Layout>()
  for (const o of inp.objects) {
    if (o.kind === 'text') {
      const lay = await textLayoutFor(inp.fonts, o)
      if (lay.unsupported.length)
        throw new PdfError(
          'unsupported',
          unsupportedMessage(lay.unsupported, `Page ${o.page + 1}, text box`),
        )
      layouts.set(o.id, lay)
    } else if (o.kind === 'image' && !inp.assets.has(o.assetId))
      throw new PdfError('invalid', 'An image could not be found. Add it again.')
  }
  const geoms = new Map<number, ReturnType<typeof readPageGeom>>()
  for (const p of byPage.keys()) {
    const g = readPageGeom(doc.getPage(p))
    if (g.ambiguous)
      throw new PdfError(
        'unsupported',
        `Page ${p + 1} has a crop area outside the page, which different viewers show differently, so nothing can be placed on it reliably. Nothing was changed.`,
      )
    const v = inp.viewer?.(p)
    if (v && !agreesWithViewer(g, v))
      throw new PdfError(
        'unsupported',
        `We read the size of page ${p + 1} differently than the viewer does, so placing things on it could be inexact. Nothing was changed.`,
      )
    geoms.set(p, g)
  }
  const images = new Map<string, Awaited<ReturnType<PDFDocument['embedPng']>>>()
  const embedImage = async (o: ImageObject) => {
    let img = images.get(o.assetId)
    if (!img) {
      const a = inp.assets.get(o.assetId)!
      try {
        img = a.mime === 'image/png' ? await doc.embedPng(a.bytes) : await doc.embedJpg(a.bytes)
      } catch {
        throw new PdfError(
          'invalid',
          'A picture you added is damaged and could not be embedded. Remove it or add a different file.',
        )
      }
      images.set(o.assetId, img)
    }
    return img
  }

  // 2) draw
  for (const [pi, objs] of byPage) {
    const page: PDFPage = doc.getPage(pi)
    const g = geoms.get(pi)!
    const fontNames = new Map<string, string>()
    const imgNames = new Map<string, string>()
    const gsNames = new Map<string, string>()
    const fontName = async (o: TextObject, subset: Parameters<FontService['embedFor']>[2]) => {
      const key = `${o.font.family}|${o.font.bold}|${o.font.italic}|${subset}`
      let nm = fontNames.get(key)
      if (!nm) {
        const f: PDFFont = await inp.fonts.embedFor(doc, o.font, subset)
        nm = page.node.newFontDictionary('OTF', f.ref).toString().slice(1)
        fontNames.set(key, nm)
      }
      return nm
    }
    const gsName = (opacity: number, multiply: boolean) => {
      const key = `${opacity}|${multiply}`
      let nm = gsNames.get(key)
      if (!nm) {
        const d = doc.context.obj({
          Type: 'ExtGState',
          ca: opacity,
          CA: opacity,
          ...(multiply ? { BM: 'Multiply' } : {}),
        })
        nm = page.node.newExtGState('OTG', doc.context.register(d)).toString().slice(1)
        gsNames.set(key, nm)
      }
      return nm
    }
    let body = ''
    for (const o of objs) {
      const lay = o.kind === 'text' ? layouts.get(o.id)! : null
      const h = lay ? lay.height : o.h
      let s = `q\n${nums(Math.cos((o.rot * Math.PI) / 180), Math.sin((o.rot * Math.PI) / 180), -Math.sin((o.rot * Math.PI) / 180), Math.cos((o.rot * Math.PI) / 180), o.cx, o.cy)} cm\n`
      const opacity = Math.min(1, Math.max(0, o.opacity))
      const multiply = o.kind === 'highlight'
      if (o.kind !== 'cover' && (opacity < 1 || multiply)) s += `/${gsName(opacity, multiply)} gs\n`
      const w = o.w
      switch (o.kind) {
        case 'rect':
        case 'ellipse': {
          const fill = o.fill !== ''
          const stroke = o.strokeWidth > 0
          if (fill) s += `${rgb(o.fill)} rg\n`
          if (stroke)
            s += `${rgb(o.stroke)} RG\n${n(o.strokeWidth)} w\n${o.dashed ? `[${n(o.strokeWidth * 3)} ${n(o.strokeWidth * 2)}] 0 d\n` : ''}`
          if (o.kind === 'rect') s += `${nums(-w / 2, -h / 2, w, h)} re\n`
          else {
            const rx = w / 2
            const ry = h / 2
            s += `${nums(rx, 0)} m\n${nums(rx, ry * KAPPA, rx * KAPPA, ry, 0, ry)} c\n${nums(-rx * KAPPA, ry, -rx, ry * KAPPA, -rx, 0)} c\n${nums(-rx, -ry * KAPPA, -rx * KAPPA, -ry, 0, -ry)} c\n${nums(rx * KAPPA, -ry, rx, -ry * KAPPA, rx, 0)} c\nh\n`
          }
          s += fill && stroke ? 'B\n' : fill ? 'f\n' : stroke ? 'S\n' : 'n\n'
          break
        }
        case 'line':
        case 'arrow': {
          const x1 = o.flipX ? w / 2 : -w / 2
          const y1 = o.flipY ? h / 2 : -h / 2
          const x2 = -x1
          const y2 = -y1
          const sw = Math.max(0.1, o.strokeWidth)
          s += `${rgb(o.stroke)} RG\n${rgb(o.stroke)} rg\n${n(sw)} w\n1 J\n1 j\n`
          if (o.kind === 'line') s += `${nums(x1, y1)} m\n${nums(x2, y2)} l\nS\n`
          else {
            const len = Math.hypot(x2 - x1, y2 - y1)
            const head = Math.min(len * 0.6, Math.max(8, sw * 4))
            const ang = Math.atan2(y2 - y1, x2 - x1)
            const bx = x2 - Math.cos(ang) * head * 0.9
            const by = y2 - Math.sin(ang) * head * 0.9
            const hw = head * 0.45
            s += `${nums(x1, y1)} m\n${nums(bx, by)} l\nS\n${nums(x2, y2)} m\n${nums(bx - Math.sin(ang) * hw, by + Math.cos(ang) * hw)} l\n${nums(bx + Math.sin(ang) * hw, by - Math.cos(ang) * hw)} l\nh\nf\n`
          }
          break
        }
        case 'ink': {
          s += `${rgb(o.stroke)} RG\n${n(Math.max(0.1, o.strokeWidth))} w\n1 J\n1 j\n`
          const sx = o.w / Math.max(1e-6, o.bw)
          const sy = o.h / Math.max(1e-6, o.bh)
          for (const st of o.strokes)
            if (st.length >= 2) s += `${segOps(smoothPath(st, sx, sy))}\nS\n`
          break
        }
        case 'highlight':
          s += `${rgb(o.color)} rg\n${nums(-w / 2, -h / 2, w, h)} re\nf\n`
          break
        case 'underline':
        case 'strike': {
          const y = o.kind === 'underline' ? h / 2 - o.strokeWidth / 2 : 0
          s += `${rgb(o.color)} RG\n${n(o.strokeWidth)} w\n${nums(-w / 2, y)} m\n${nums(w / 2, y)} l\nS\n`
          break
        }
        case 'cover':
          s += `${rgb(o.fill)} rg\n${nums(-w / 2, -h / 2, w, h)} re\nf\n`
          break
        case 'image': {
          const img = await embedImage(o)
          let nm = imgNames.get(o.assetId)
          if (!nm) {
            nm = page.node.newXObject('OTI', img.ref).toString().slice(1)
            imgNames.set(o.assetId, nm)
          }
          s += `${nums(w, 0, 0, -h, -w / 2, h / 2)} cm\n/${nm} Do\n`
          break
        }
        case 'text': {
          s += `${rgb(o.color)} rg\n`
          for (const line of lay!.lines) {
            const y = -h / 2 + line.baseline
            for (const part of line.parts) {
              const f = await inp.fonts.embedFor(doc, o.font, part.subset)
              const nm = await fontName(o, part.subset)
              s += `BT\n/${nm} ${n(o.size)} Tf\n${nums(1, 0, 0, -1, -w / 2 + part.x, y)} Tm\n${f.encodeText(part.text).toString()} Tj\nET\n`
            }
          }
          break
        }
      }
      body += s + 'Q\n'
    }
    const depth = graphicsDepth(page)
    if (depth === null)
      notes.push(
        `Page ${pi + 1}: the existing content could not be read to check its graphics state; items were added after it.`,
      )
    else if (depth < 0) notes.push(`Page ${pi + 1}: its content has more restores than saves.`)
    const pad = depth && depth > 0 ? 'Q\n'.repeat(Math.min(depth, 1000)) : ''
    const text = `${pad}q\n${nums(...pageMatrix(g))} cm\n${body}Q\n`
    page.node.normalize() // wraps the original content in q ... Q so its graphics state cannot leak into ours
    const stream = doc.context.flateStream(text)
    page.node.addContentStream(doc.context.register(stream))
  }
  const bytes = await doc.save()
  return { bytes, pagesTouched: byPage.size, objects: inp.objects.length, notes }
}
