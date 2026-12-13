import type * as PdfJs from 'pdfjs-dist'
import { centreColour, estimateColour, type ColourEstimate } from './colour'

type Page = PdfJs.PDFPageProxy

interface Region {
  x: number
  y: number
  w: number
  h: number
}

/** Renders only `r` (display units) of the page into a small canvas and returns its pixels. Nothing is kept afterwards. */
async function renderRegion(page: Page, r: Region, scale: number) {
  const vp = page.getViewport({ scale })
  const w = Math.max(1, Math.round(r.w * scale))
  const h = Math.max(1, Math.round(r.h * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('no canvas')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  try {
    await page.render({
      canvas,
      canvasContext: ctx,
      viewport: vp,
      transform: [1, 0, 0, 1, -r.x * scale, -r.y * scale],
    }).promise
    return { data: ctx.getImageData(0, 0, w, h).data, w, h }
  } finally {
    canvas.width = 0
    canvas.height = 0
    page.cleanup()
  }
}

const clamp = (r: Region, pw: number, ph: number): Region => {
  const x = Math.max(0, Math.min(pw - 1, r.x))
  const y = Math.max(0, Math.min(ph - 1, r.y))
  return { x, y, w: Math.max(1, Math.min(pw - x, r.w)), h: Math.max(1, Math.min(ph - y, r.h)) }
}

/** Colour of a text run: render its box (padded so the border ring is background) and take the mode of the stroke cores. */
export async function sampleRunColour(
  page: Page,
  rect: Region,
  pageW: number,
  pageH: number,
): Promise<ColourEstimate> {
  const pad = 2
  const r = clamp(
    { x: rect.x - pad, y: rect.y - pad, w: rect.w + 2 * pad, h: rect.h + 2 * pad },
    pageW,
    pageH,
  )
  const scale = Math.max(1, Math.min(4, 1400 / Math.max(r.w, r.h), 900 / Math.max(1, r.h)))
  const { data, w, h } = await renderRegion(page, r, scale)
  return estimateColour(data, w, h)
}

/** Colour under a point (scanned pages and anything that is not text): the middle of a small region. */
export async function samplePointColour(
  page: Page,
  x: number,
  y: number,
  pageW: number,
  pageH: number,
): Promise<string> {
  const r = clamp({ x: x - 4, y: y - 4, w: 8, h: 8 }, pageW, pageH)
  const { data, w, h } = await renderRegion(page, r, 4)
  return centreColour(data, w, h)
}
