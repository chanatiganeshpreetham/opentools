import {
  degrees,
  PDFDocument,
  PDFName,
  PDFString,
  StandardFonts,
  type PDFPage,
} from '@cantoo/pdf-lib'

/** Unique visible text of page `p` of fixture file `f`: the oracle reads this back from the output. */
export const labelOf = (f: number, p: number) => `F${f}-P${p}`

/** Distinct width per page so that identity can also be read from the geometry alone. */
export const widthOf = (f: number, p: number) => 200 + 4 * (f * 40 + p)
export const heightOf = (f: number, p: number) => 300 + 3 * p + 5 * f
/** The page's own /Rotate: varies per page so "own rotation plus delta" is exercised. */
export const rotateOf = (f: number, p: number) => (((f + p) % 4) * 90) as 0 | 90 | 180 | 270
/** Pages with p % 5 === 2 get a CropBox inset by 10 pt on every side. */
export const hasCrop = (p: number) => p % 5 === 2

export interface FixtureOptions {
  /** Put /Rotate on the Pages node instead of each page (inherited), for pages that have one. */
  inheritRotate?: boolean
  /** Add a link to a website on every page, and a link to page 0 on page 1 (internal). */
  links?: boolean
}

/**
 * A PDF whose page p has: the text label "F{f}-P{p}", its own size, its own /Rotate (0..270), and a CropBox on
 * some pages. Used by the unit tests and by the pypdf cross-check.
 */
export async function makeLabelled(
  f: number,
  pages: number,
  opts: FixtureOptions = {},
): Promise<Uint8Array> {
  const d = await PDFDocument.create()
  const font = await d.embedFont(StandardFonts.Helvetica)
  const made: PDFPage[] = []
  for (let p = 0; p < pages; p++) {
    const page = d.addPage([widthOf(f, p), heightOf(f, p)])
    page.drawText(labelOf(f, p), { x: 20, y: 60, size: 24, font })
    if (hasCrop(p)) {
      page.setCropBox(10, 10, widthOf(f, p) - 20, heightOf(f, p) - 20)
    }
    if (!opts.inheritRotate) page.setRotation(degrees(rotateOf(f, p)))
    made.push(page)
  }
  if (opts.inheritRotate) {
    // Same rotation for every page, stored once on the Pages node.
    const pagesNode = d.catalog.lookup(PDFName.of('Pages'))
    ;(pagesNode as unknown as { set(k: PDFName, v: unknown): void }).set(
      PDFName.of('Rotate'),
      d.context.obj(90),
    )
  }
  if (opts.links) {
    const ctx = d.context
    for (const [p, page] of made.entries()) {
      const annots = [
        ctx.register(
          ctx.obj({
            Type: 'Annot',
            Subtype: 'Link',
            Rect: [10, 10, 80, 40],
            Border: [0, 0, 0],
            A: { S: 'URI', URI: PDFString.of(`https://example.com/${f}/${p}`) },
          }),
        ),
      ]
      if (p === 1 && made[0])
        annots.push(
          ctx.register(
            ctx.obj({
              Type: 'Annot',
              Subtype: 'Link',
              Rect: [100, 10, 180, 40],
              Border: [0, 0, 0],
              Dest: [made[0].ref, PDFName.of('Fit')],
            }),
          ),
        )
      page.node.set(PDFName.of('Annots'), ctx.obj(annots))
    }
  }
  return d.save()
}

/** Text field with widgets on page 0 and on the last page (one field, two widgets): the stray-page case. */
export async function makeFormAcrossPages(pages: number): Promise<Uint8Array> {
  const d = await PDFDocument.create()
  const font = await d.embedFont(StandardFonts.Helvetica)
  const ps = Array.from({ length: pages }, (_, p) => {
    const page = d.addPage([300 + p, 400])
    page.drawText(`FORM-P${p}`, { x: 20, y: 300, size: 24, font })
    return page
  })
  const group = d.getForm().createRadioGroup('choice')
  group.addOptionToPage('a', ps[0] as PDFPage, { x: 20, y: 100, width: 20, height: 20 })
  group.addOptionToPage('b', ps[ps.length - 1] as PDFPage, { x: 20, y: 100, width: 20, height: 20 })
  return d.save()
}
