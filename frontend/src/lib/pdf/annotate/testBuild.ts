import { PDFDocument, PDFName, PDFNumber, StandardFonts } from '@cantoo/pdf-lib'
import type { TextObject, PageObject, ShapeObject } from './model'

export const textObj = (p: Partial<TextObject> & { id: string }): TextObject => ({
  kind: 'text',
  page: 0,
  cx: 150,
  cy: 100,
  w: 200,
  h: 20,
  rot: 0,
  opacity: 1,
  text: 'Hello',
  font: { family: 'noto', bold: false, italic: false },
  size: 14,
  color: '#000000',
  align: 'left',
  lineHeight: 1.3,
  ...p,
})

export const rectObj = (p: Partial<ShapeObject> & { id: string }): ShapeObject => ({
  kind: 'rect',
  page: 0,
  cx: 50,
  cy: 50,
  w: 12,
  h: 12,
  rot: 0,
  opacity: 1,
  stroke: '#000000',
  strokeWidth: 0,
  fill: '#ff0000',
  dashed: false,
  ...p,
})

/** A blank page document with real text in the original content so extraction can be compared. */
export async function simplePdf(
  opts: {
    pages?: number
    size?: [number, number]
    rotate?: number
    text?: string
    rawContent?: string
  } = {},
): Promise<Uint8Array> {
  const d = await PDFDocument.create()
  const f = await d.embedFont(StandardFonts.Helvetica)
  for (let i = 0; i < (opts.pages ?? 1); i++) {
    const p = d.addPage(opts.size ?? [300, 400])
    if (opts.rotate) p.node.set(PDFName.of('Rotate'), PDFNumber.of(opts.rotate))
    if (opts.text) p.drawText(opts.text, { x: 20, y: 300, size: 12, font: f })
    if (opts.rawContent)
      p.node.addContentStream(d.context.register(d.context.flateStream(opts.rawContent)))
  }
  return d.save()
}

export type { PageObject }
