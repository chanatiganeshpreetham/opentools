import { expect, test, type Page } from '@playwright/test'
import { unzipSync } from 'fflate'
import { readFile } from 'node:fs/promises'
import { deflateSync } from 'node:zlib'

// ---- helpers: build images in Node, inspect results by decoding them in the browser ----

function crc(buf: Buffer): number {
  let c = ~0
  for (const b of buf) {
    c ^= b
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  }
  return ~c >>> 0
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type), data])
  const c = Buffer.alloc(4)
  c.writeUInt32BE(crc(body))
  return Buffer.concat([len, body, c])
}
/** RGBA PNG; `px(x,y)` gives [r,g,b,a]. */
function png(
  w: number,
  h: number,
  px: (x: number, y: number) => number[],
  extra: Buffer[] = [],
): Buffer {
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0
    for (let x = 0; x < w; x++) Buffer.from(px(x, y)).copy(raw, y * (w * 4 + 1) + 1 + x * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    ...extra,
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
const half = (x: number) => (x < 10 ? [255, 0, 0, 255] : [0, 0, 255, 255])

const f = (name: string, buffer: Buffer, mimeType = 'image/png') => ({ name, mimeType, buffer })
const open = async (page: Page, id: string) => {
  await page.goto(`/tools/${id}`)
  await expect(page.locator('input[type=file]')).toBeAttached()
}
const upload = (page: Page, files: ReturnType<typeof f>[]) =>
  page.locator('input[type=file]').setInputFiles(files)

async function download(page: Page, name: RegExp | string = /^Download /): Promise<Buffer> {
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name }).first().click(),
  ])
  return readFile((await dl.path()) as string)
}

/** Decode in the browser; returns size, detected type and sampled pixels. */
async function inspect(page: Page, buf: Buffer, points: [number, number][] = []) {
  return page.evaluate(
    async ({ b64, points }) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
      const bmp = await createImageBitmap(new Blob([bytes]), { imageOrientation: 'none' })
      const c = new OffscreenCanvas(bmp.width, bmp.height)
      const ctx = c.getContext('2d')!
      ctx.drawImage(bmp, 0, 0)
      return {
        width: bmp.width,
        height: bmp.height,
        pixels: points.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data)),
      }
    },
    { b64: buf.toString('base64'), points },
  )
}
const near = (a: number[], b: number[], tol = 12) =>
  a.every((v, i) => Math.abs(v - (b[i] as number)) <= tol)

test('rotate 90 clockwise puts the left half on top and swaps the size; PNG keeps pixels', async ({
  page,
}) => {
  await open(page, 'rotate-flip-image')
  await upload(page, [f('wide.png', png(20, 10, half))])
  await page.getByRole('button', { name: 'Rotate 90° clockwise' }).click()
  await expect(page.getByTestId('steps')).toContainText('Rotate 90° clockwise')
  await page.getByLabel('Output format').selectOption('png')
  await page.getByRole('button', { name: 'Apply' }).click()
  const out = await download(page)
  const r = await inspect(page, out, [
    [5, 2],
    [5, 17],
  ])
  expect([r.width, r.height]).toEqual([10, 20])
  expect(r.pixels[0]).toEqual([255, 0, 0, 255])
  expect(r.pixels[1]).toEqual([0, 0, 255, 255])
})

test('flip left-right then rotate 180 gives a top-bottom mirror', async ({ page }) => {
  await open(page, 'rotate-flip-image')
  await upload(page, [
    f(
      'wide.png',
      png(20, 10, (_x, y) => (y < 5 ? [255, 0, 0, 255] : [0, 255, 0, 255])),
    ),
  ])
  await page.getByRole('button', { name: 'Flip left-right' }).click()
  await page.getByRole('button', { name: 'Rotate 180°' }).click()
  await page.getByLabel('Output format').selectOption('png')
  await page.getByRole('button', { name: 'Apply' }).click()
  const r = await inspect(page, await download(page), [
    [3, 1],
    [3, 8],
  ])
  expect([r.width, r.height]).toEqual([20, 10])
  expect(r.pixels[0]).toEqual([0, 255, 0, 255])
  expect(r.pixels[1]).toEqual([255, 0, 0, 255])
})

test('favicon maker creates a ZIP with a valid ICO and correctly sized PNGs', async ({ page }) => {
  await open(page, 'favicon-maker')
  await upload(page, [
    f(
      'logo.png',
      png(64, 40, (x) => (x < 32 ? [255, 0, 0, 255] : [0, 0, 255, 255])),
    ),
  ])
  await page.getByRole('button', { name: 'Create favicons' }).click()
  const zip = unzipSync(new Uint8Array(await download(page)))
  expect(Object.keys(zip).sort()).toEqual([
    'android-chrome-192x192.png',
    'android-chrome-512x512.png',
    'apple-touch-icon.png',
    'favicon-16x16.png',
    'favicon-32x32.png',
    'favicon.ico',
    'head-snippet.html',
  ])
  const ico = Buffer.from(zip['favicon.ico'] as Uint8Array)
  expect([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)]).toEqual([0, 1, 3])
  for (const [i, size] of [16, 32, 48].entries()) {
    expect(ico[6 + 16 * i]).toBe(size)
    const len = ico.readUInt32LE(6 + 16 * i + 8)
    const off = ico.readUInt32LE(6 + 16 * i + 12)
    const r = await inspect(page, ico.subarray(off, off + len))
    expect([r.width, r.height]).toEqual([size, size])
  }
  const apple = await inspect(page, Buffer.from(zip['apple-touch-icon.png'] as Uint8Array), [
    [20, 90],
    [160, 90],
  ])
  expect([apple.width, apple.height]).toEqual([180, 180])
  expect(near(apple.pixels[0] as number[], [255, 0, 0, 255])).toBe(true)
  expect(near(apple.pixels[1] as number[], [0, 0, 255, 255])).toBe(true)
})
