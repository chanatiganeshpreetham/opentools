import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { PdfError } from './errors'
import { LIMITS } from './limits'
import { parsePageSpec } from './ranges'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export type ImageFormat = 'png' | 'jpeg'
export interface RenderOptions {
  dpi: number
  format: ImageFormat
  /** Page spec such as "1-3,5"; empty means all pages. */
  spec: string
  signal?: AbortSignal
  onProgress?: (done: number, total: number) => void
}
export interface RenderedImage {
  name: string
  bytes: Uint8Array
  width: number
  height: number
}

const ASSETS = `${import.meta.env.BASE_URL}pdfjs/`

/** Render PDF pages to PNG/JPEG using pdf.js (runs in the browser; nothing is uploaded). */
export async function renderPdfToImages(
  data: Uint8Array,
  opts: RenderOptions,
): Promise<RenderedImage[]> {
  // pdf.js transfers the buffer to its worker, so give it a copy.
  const task = pdfjs.getDocument({
    data: data.slice(),
    cMapUrl: `${ASSETS}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${ASSETS}standard_fonts/`,
    wasmUrl: `${ASSETS}wasm/`,
    iccUrl: `${ASSETS}iccs/`,
  })
  let doc: pdfjs.PDFDocumentProxy
  try {
    doc = await task.promise
  } catch (e) {
    if (e instanceof Error && e.name === 'PasswordException')
      throw new PdfError(
        'encrypted',
        'This PDF is password-protected. Use Unlock PDF to remove the password first, then try again.',
      )
    throw new PdfError('invalid', 'This file is not a readable PDF. It may be damaged.')
  }
  try {
    const n = doc.numPages
    const pages = opts.spec.trim()
      ? parsePageSpec(opts.spec, n)
      : Array.from({ length: n }, (_, i) => i)
    const scale = opts.dpi / 72
    const pad = String(n).length
    const out: RenderedImage[] = []
    for (const [k, idx] of pages.entries()) {
      if (opts.signal?.aborted) throw new PdfError('cancelled', 'Cancelled.')
      const page = await doc.getPage(idx + 1)
      const viewport = page.getViewport({ scale })
      const width = Math.ceil(viewport.width)
      const height = Math.ceil(viewport.height)
      if (width * height > LIMITS.maxRenderPixels)
        throw new PdfError(
          'too_large',
          `Page ${idx + 1} would be ${width}×${height} pixels at ${opts.dpi} DPI. Choose a lower resolution.`,
        )
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new PdfError('unsupported', 'Your browser cannot create a drawing surface.')
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, width, height)
      await page.render({ canvas, canvasContext: ctx, viewport }).promise
      const blob = await new Promise<Blob | null>((res) =>
        canvas.toBlob(res, opts.format === 'png' ? 'image/png' : 'image/jpeg', 0.92),
      )
      canvas.width = 0
      canvas.height = 0
      page.cleanup()
      if (!blob) throw new PdfError('unsupported', 'Your browser could not encode the image.')
      out.push({
        name: `page-${String(idx + 1).padStart(pad, '0')}.${opts.format === 'png' ? 'png' : 'jpg'}`,
        bytes: new Uint8Array(await blob.arrayBuffer()),
        width,
        height,
      })
      opts.onProgress?.(k + 1, pages.length)
    }
    return out
  } finally {
    await task.destroy()
  }
}
