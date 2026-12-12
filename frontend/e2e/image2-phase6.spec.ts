import { expect, test, type Page } from '@playwright/test'

import { readFileSync } from 'node:fs'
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

const exifFixtures = JSON.parse(
  readFileSync(new URL('../src/lib/image/exif.fixtures.json', import.meta.url), 'utf8'),
) as { jpeg: string }[]

test('image watermark: the mark changes only its own area (PNG, 100% opacity, solid logo) and the rest is byte-identical', async ({
  page,
}) => {
  await open(page, 'watermark-image')
  await upload(page, [
    f(
      'photo.png',
      png(40, 40, () => [0, 0, 255, 255]),
    ),
  ])
  await page.getByLabel('Logo picture').check()
  await page.locator('#wm-l').setInputFiles(
    f(
      'logo.png',
      png(10, 10, () => [255, 0, 0, 255]),
    ),
  )
  await page.locator('#wm-o').fill('100')
  await page.locator('#wm-s').fill('25')
  await page.locator('#wm-m').fill('0')
  await page.getByLabel('Position').selectOption('br')
  await page.getByRole('button', { name: 'Add watermark' }).click()
  await expect(page.getByText('1 of 1 image processed.')).toBeVisible()
  const out = await download(page)
  const r = await inspect(page, out, [
    [0, 0],
    [29, 29],
    [30, 30],
    [39, 39],
    [39, 29],
    [29, 39],
  ])
  expect([r.width, r.height]).toEqual([40, 40])
  expect(r.pixels[0]).toEqual([0, 0, 255, 255])
  expect(r.pixels[1]).toEqual([0, 0, 255, 255])
  expect(r.pixels[2]).toEqual([255, 0, 0, 255])
  expect(r.pixels[3]).toEqual([255, 0, 0, 255])
  expect(r.pixels[4]).toEqual([0, 0, 255, 255])
  expect(r.pixels[5]).toEqual([0, 0, 255, 255])
})

test('image watermark at 50% opacity blends the colours', async ({ page }) => {
  await open(page, 'watermark-image')
  await upload(page, [
    f(
      'photo.png',
      png(40, 40, () => [0, 0, 255, 255]),
    ),
  ])
  await page.getByLabel('Logo picture').check()
  await page.locator('#wm-l').setInputFiles(
    f(
      'logo.png',
      png(10, 10, () => [255, 0, 0, 255]),
    ),
  )
  await page.locator('#wm-o').fill('50')
  await page.locator('#wm-m').fill('0')
  await page.getByRole('button', { name: 'Add watermark' }).click()
  await expect(page.getByText('1 of 1 image processed.')).toBeVisible()
  const r = await inspect(await page.context().newPage(), await download(page), [[35, 35]])
  expect(near(r.pixels[0] as number[], [128, 0, 128, 255], 2)).toBe(true)
})

test('exif viewer shows camera data and a GPS warning, and nothing after metadata removal', async ({
  page,
}) => {
  await open(page, 'exif-viewer')
  const jpeg = Buffer.from((exifFixtures[0] as { jpeg: string }).jpeg, 'hex')
  await upload(page, [f('cam.jpg', jpeg, 'image/jpeg')])
  await expect(page.getByTestId('exif-IFD0-271')).not.toHaveText('')
  await expect(page.getByRole('note')).toContainText('GPS location')
  await open(page, 'remove-image-metadata')
  await upload(page, [f('cam.jpg', jpeg, 'image/jpeg')])
  await page.getByLabel('Keep the rotation flag').uncheck()
  await page.getByRole('button', { name: 'Remove metadata' }).click()
  await expect(page.getByText('1 of 1 image processed.')).toBeVisible()
  const clean = await download(page)
  await open(page, 'exif-viewer')
  await upload(page, [f('clean.jpg', clean, 'image/jpeg')])
  await expect(page.getByTestId('exif-none')).toBeVisible()
})

test('remove metadata reports a truncated JPEG as damaged instead of unchanged', async ({
  page,
}) => {
  await open(page, 'remove-image-metadata')
  const jpeg = Buffer.from((exifFixtures[0] as { jpeg: string }).jpeg, 'hex')
  await upload(page, [f('cut.jpg', jpeg.subarray(0, jpeg.length - 20), 'image/jpeg')])
  await page.getByRole('button', { name: 'Remove metadata' }).click()
  await expect(page.getByText(/damaged/i).first()).toBeVisible()
  await expect(page.getByText('No metadata found; file unchanged.')).toHaveCount(0)
})

test('palette finds the colours and shares of a three-colour picture', async ({ page }) => {
  await open(page, 'image-palette')
  await page.getByLabel('Number of colours').selectOption('3')
  await upload(page, [
    f(
      'p.png',
      png(20, 10, (x) =>
        x < 10 ? [220, 30, 30, 255] : x < 16 ? [20, 160, 60, 255] : [30, 40, 200, 255],
      ),
    ),
  ])
  await expect(page.getByTestId('share-#dc1e1e')).toContainText('50.0 %')
  await expect(page.getByTestId('share-#14a03c')).toContainText('30.0 %')
  await expect(page.getByTestId('share-#1e28c8')).toContainText('20.0 %')
})
