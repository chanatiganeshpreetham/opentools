import { buildIco } from './ico'
import { ImageError } from './errors'
import { loadPixels } from './canvas'
import { zipFiles } from '../zip'

export const PNG_SIZES = [16, 32, 48, 180, 192, 512] as const
export const ICO_SIZES = [16, 32, 48] as const
export type Fit = 'cover' | 'contain'

async function render(
  bitmapSource: HTMLCanvasElement,
  size: number,
  fit: Fit,
): Promise<Uint8Array> {
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')
  if (!ctx) throw new ImageError('unsupported', 'Your browser cannot create a drawing surface.')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  const w = bitmapSource.width
  const h = bitmapSource.height
  if (fit === 'cover') {
    const s = Math.min(w, h)
    ctx.drawImage(bitmapSource, (w - s) / 2, (h - s) / 2, s, s, 0, 0, size, size)
  } else {
    const k = size / Math.max(w, h)
    ctx.drawImage(bitmapSource, (size - w * k) / 2, (size - h * k) / 2, w * k, h * k)
  }
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'))
  c.width = 0
  c.height = 0
  if (!blob) throw new ImageError('unsupported', 'Your browser could not create a PNG.')
  return new Uint8Array(await blob.arrayBuffer())
}

export const HEAD_SNIPPET = `<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
`

/** Build favicon.ico (16, 32, 48) and PNG icons from one picture and return them as a ZIP. */
export async function makeFaviconZip(
  file: Blob & { name?: string },
  fit: Fit,
): Promise<{ zip: Uint8Array; sourceSize: [number, number] }> {
  const px = await loadPixels(file)
  const src = document.createElement('canvas')
  src.width = px.width
  src.height = px.height
  src
    .getContext('2d')
    ?.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0)
  try {
    const pngs = new Map<number, Uint8Array>()
    for (const s of PNG_SIZES) pngs.set(s, await render(src, s, fit))
    const ico = buildIco(ICO_SIZES.map((s) => ({ size: s, png: pngs.get(s) as Uint8Array })))
    const enc = new TextEncoder()
    const files = [
      { name: 'favicon.ico', bytes: ico },
      { name: 'favicon-16x16.png', bytes: pngs.get(16) as Uint8Array },
      { name: 'favicon-32x32.png', bytes: pngs.get(32) as Uint8Array },
      { name: 'apple-touch-icon.png', bytes: pngs.get(180) as Uint8Array },
      { name: 'android-chrome-192x192.png', bytes: pngs.get(192) as Uint8Array },
      { name: 'android-chrome-512x512.png', bytes: pngs.get(512) as Uint8Array },
      { name: 'head-snippet.html', bytes: enc.encode(HEAD_SNIPPET) },
    ]
    return { zip: zipFiles(files), sourceSize: [px.width, px.height] }
  } finally {
    src.width = 0
    src.height = 0
  }
}
