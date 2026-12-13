import { PDFDocument, PDFString, rgb, type PDFFont, type PDFPage } from '@cantoo/pdf-lib'
import { getFontService } from '../fonts/fontLoader'
import type { FontService } from '../fonts/fontService'
import { MdError } from './errors'
import { layoutBlocks, type LaidDoc } from './layout'
import { DEFAULT_MD_OPTIONS, type MdOptions } from './options'
import { parseMarkdown } from './parse'

export interface MdPdfResult {
  bytes: Uint8Array
  pages: number
  warnings: string[]
  /** Only for tests and the verification script. */
  laid: LaidDoc
}

function safeUri(u: string): string | null {
  try {
    if (/^https?:/i.test(u)) return new URL(u).href
    return /^[\x21-\x7e]+$/.test(u) ? u : null
  } catch {
    return null
  }
}

async function draw(laid: LaidDoc, svc: FontService, title: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.setProducer('OpenTools')
  doc.setCreator('OpenTools Markdown to PDF')
  if (title) doc.setTitle(title)
  const fonts = new Map<string, PDFFont>()
  const font = async (
    spec: Parameters<FontService['embedFor']>[1],
    subset: Parameters<FontService['embedFor']>[2],
  ) => {
    const k = `${spec.family}|${spec.bold}|${spec.italic}|${subset ?? ''}`
    let f = fonts.get(k)
    if (!f) fonts.set(k, (f = await svc.embedFor(doc, spec, subset)))
    return f
  }
  const H = laid.height
  for (const p of laid.pages) {
    const page: PDFPage = doc.addPage([laid.width, H])
    for (const r of p.under)
      page.drawRectangle({
        x: r.x,
        y: H - r.y - r.h,
        width: r.w,
        height: r.h,
        ...(r.fill ? { color: rgb(...r.fill) } : {}),
        ...(r.stroke ? { borderColor: rgb(...r.stroke), borderWidth: 0.6 } : {}),
      })
    for (const t of p.text)
      page.drawText(t.text, {
        x: t.x,
        y: H - t.base,
        size: t.size,
        font: await font(t.spec, t.subset),
        color: rgb(...t.color),
      })
    for (const l of p.over)
      page.drawLine({
        start: { x: l.x1, y: H - l.y1 },
        end: { x: l.x2, y: H - l.y2 },
        thickness: l.width,
        color: rgb(...l.color),
      })
    for (const l of p.links) {
      const uri = safeUri(l.uri)
      if (!uri) continue
      const annot = doc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [l.x, H - l.y - l.h, l.x + l.w, H - l.y],
        Border: [0, 0, 0],
        F: 4,
        A: { Type: 'Action', S: 'URI', URI: PDFString.of(uri) },
      })
      page.node.addAnnot(doc.context.register(annot))
    }
  }
  return doc.save()
}

/** Markdown text to a text PDF. Throws MdError with a plain-language message for anything it refuses. */
export async function markdownToPdf(
  md: string,
  options: MdOptions = DEFAULT_MD_OPTIONS,
  svc: FontService = getFontService(),
): Promise<MdPdfResult> {
  const parsed = parseMarkdown(md)
  if (parsed.blocks.length === 0) throw new MdError('There is no text to put in the PDF.')
  const laid = await layoutBlocks(parsed.blocks, options, svc)
  const first = parsed.blocks.find((b) => b.t === 'heading')
  const title =
    first && first.t === 'heading'
      ? first.spans
          .map((s) => ('text' in s ? s.text : ' '))
          .join('')
          .slice(0, 120)
      : ''
  const bytes = await draw(laid, svc, title)
  return { bytes, pages: laid.pages.length, warnings: parsed.warnings, laid }
}
