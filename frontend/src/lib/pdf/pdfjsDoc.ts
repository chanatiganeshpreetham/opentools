import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { PdfError } from './errors'
import { LIMITS } from './limits'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
const ASSETS = `${import.meta.env.BASE_URL}pdfjs/`

/** Opens a PDF with pdf.js in the browser; translates failures into user-facing errors. */
export async function openPdfJs(
  data: Uint8Array,
  /** Optional shared worker, so many open documents do not each start their own. */
  worker?: pdfjs.PDFWorker,
): Promise<{ doc: pdfjs.PDFDocumentProxy; destroy: () => Promise<void> }> {
  if (data.length === 0) throw new PdfError('empty', 'The file is empty.')
  const task = pdfjs.getDocument({
    data: data.slice(),
    cMapUrl: `${ASSETS}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${ASSETS}standard_fonts/`,
    wasmUrl: `${ASSETS}wasm/`,
    iccUrl: `${ASSETS}iccs/`,
    ...(worker ? { worker } : {}),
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
    return { doc, destroy: () => task.destroy() }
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
