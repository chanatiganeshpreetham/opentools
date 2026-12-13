import type * as PdfJs from 'pdfjs-dist'
import { PdfError } from '../errors'
import { LIMITS } from '../limits'
import { resolveGeom, type PageGeom, type ViewerPageInfo } from '../geometry/pageGeometry'

export interface ViewDoc {
  pdfjs: typeof PdfJs
  doc: PdfJs.PDFDocumentProxy
  pages: number
  destroy: () => Promise<void>
}

export interface PageSize {
  geom: PageGeom
  viewer: ViewerPageInfo
}

/**
 * Opens a PDF for viewing with pdf.js (loaded on demand, runs in its worker). Scripting is never enabled. (pdfjs-dist 6.5.438
 * has no `isEvalSupported` option any more; its built files contain no eval or new Function, see the plan's M0 results.)
 */
export async function openForView(bytes: Uint8Array): Promise<ViewDoc> {
  if (bytes.length === 0) throw new PdfError('empty', 'The file is empty.')
  const [pdfjs] = await Promise.all([import('pdfjs-dist'), import('../pdfjsDoc')])
  const base = `${import.meta.env.BASE_URL}pdfjs/`
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    cMapUrl: `${base}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base}standard_fonts/`,
    wasmUrl: `${base}wasm/`,
    iccUrl: `${base}iccs/`,
    // exposes the real font name (Match style shows it, read only); no effect on rendering
    fontExtraProperties: true,
  })
  try {
    const doc = await task.promise
    if (doc.numPages > LIMITS.maxPages) {
      await task.destroy()
      throw new PdfError(
        'too_large',
        `PDFs over ${LIMITS.maxPages} pages are not supported in the browser.`,
      )
    }
    return { pdfjs, doc, pages: doc.numPages, destroy: () => task.destroy() }
  } catch (e) {
    if (e instanceof PdfError) throw e
    if (e instanceof Error && e.name === 'PasswordException')
      throw new PdfError(
        'encrypted',
        'This PDF is password-protected. Use Unlock PDF to remove the password first, then try again.',
      )
    throw new PdfError('invalid', 'This file is not a readable PDF. It may be damaged.')
  }
}

/** Size of one page as the viewer sees it (cheap: no rendering). */
export async function pageSize(v: ViewDoc, index: number): Promise<PageSize> {
  const p = await v.doc.getPage(index + 1)
  const viewer: ViewerPageInfo = { view: p.view, rotate: p.rotate, userUnit: p.userUnit }
  return { geom: resolveGeom({ mediaBox: p.view, rotate: p.rotate, userUnit: p.userUnit }), viewer }
}
