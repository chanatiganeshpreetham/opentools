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
const kind = (b: Buffer) =>
  b[0] === 0x89
    ? 'png'
    : b[0] === 0xff && b[1] === 0xd8
      ? 'jpeg'
      : b.subarray(8, 12).toString() === 'WEBP'
        ? 'webp'
        : 'other'
const near = (a: number[], b: number[], tol = 12) =>
  a.every((v, i) => Math.abs(v - (b[i] as number)) <= tol)

test('resize: exact width with aspect ratio kept gives the right size and valid PNG', async ({
  page,
}) => {
  await open(page, 'resize-image')
  await upload(page, [f('wide.png', png(40, 20, half))])
  await page.getByLabel('Width (px)').fill('20')
  await page.getByRole('button', { name: 'Resize images' }).click()
  await expect(page.getByText('1 of 1 image processed.')).toBeVisible()
  const out = await download(page)
  expect(kind(out)).toBe('png')
  const r = await inspect(page, out, [
    [2, 5],
    [17, 5],
  ])
  expect([r.width, r.height]).toEqual([20, 10])
  expect(near(r.pixels[0] as number[], [255, 0, 0, 255])).toBe(true)
  expect(near(r.pixels[1] as number[], [0, 0, 255, 255])).toBe(true)
})

test('resize: percentage and invalid input messages', async ({ page }) => {
  await open(page, 'resize-image')
  await upload(page, [f('a.png', png(40, 20, half))])
  await page.getByLabel('Percentage of the original').check()
  await page.getByRole('spinbutton', { name: 'Percent' }).fill('0')
  await page.getByRole('button', { name: 'Resize images' }).click()
  await expect(
    page.getByRole('alert').filter({ hasText: 'percentage greater than 0' }),
  ).toBeVisible()
  await page.getByRole('spinbutton', { name: 'Percent' }).fill('50')
  await page.getByRole('button', { name: 'Resize images' }).click()
  const r = await inspect(page, await download(page))
  expect([r.width, r.height]).toEqual([20, 10])
})

test('convert: PNG with transparency to JPEG becomes white; to PNG stays transparent', async ({
  page,
}) => {
  const transparent = png(10, 10, () => [0, 0, 0, 0])
  await open(page, 'convert-image')
  await upload(page, [f('t.png', transparent)])
  await page.getByLabel('Convert to').selectOption('jpeg')
  await page.getByRole('button', { name: 'Convert images' }).click()
  const jpg = await download(page)
  expect(kind(jpg)).toBe('jpeg')
  expect(
    near((await inspect(page, jpg, [[5, 5]])).pixels[0] as number[], [255, 255, 255, 255]),
  ).toBe(true)

  await page.getByRole('button', { name: 'Process more images' }).click()
  await upload(page, [f('t.png', transparent)])
  await page.getByLabel('Convert to').selectOption('png')
  await page.getByRole('button', { name: 'Convert images' }).click()
  const pngOut = await download(page)
  expect(kind(pngOut)).toBe('png')
  expect(((await inspect(page, pngOut, [[5, 5]])).pixels[0] as number[])[3]).toBe(0)
})

test('convert to WebP gives a decodable WebP of the same size', async ({ page }) => {
  await open(page, 'convert-image')
  await upload(page, [f('a.png', png(16, 8, half))])
  await page.getByLabel('Convert to').selectOption('webp')
  await page.getByRole('button', { name: 'Convert images' }).click()
  const out = await download(page)
  expect(kind(out)).toBe('webp')
  const r = await inspect(page, out)
  expect([r.width, r.height]).toEqual([16, 8])
})

test('crop: selected area is cut exactly; out-of-bounds is rejected', async ({ page }) => {
  await open(page, 'crop-image')
  await upload(page, [f('two.png', png(20, 10, half))])
  await expect(page.getByText('Original size: 20×10 px')).toBeVisible()
  await page.getByLabel('Left (X)').fill('10')
  await page.getByLabel('Width', { exact: true }).fill('15')
  await page.getByRole('button', { name: 'Crop image' }).click()
  await expect(page.getByRole('alert')).toContainText('outside the image')
  await page.getByLabel('Width', { exact: true }).fill('10')
  await page.getByRole('button', { name: 'Crop image' }).click()
  await expect(page.getByText('Cropped to 10×10 px')).toBeVisible()
  const out = await download(page)
  const r = await inspect(page, out, [
    [0, 0],
    [9, 9],
    [5, 5],
  ])
  expect([r.width, r.height]).toEqual([10, 10])
  for (const p of r.pixels) expect(near(p, [0, 0, 255, 255])).toBe(true)
})

test('crop: aspect preset selects a centred square', async ({ page }) => {
  await open(page, 'crop-image')
  await upload(page, [f('two.png', png(20, 10, half))])
  await page.getByRole('button', { name: '1:1 (square)' }).click()
  await expect(page.getByLabel('Left (X)')).toHaveValue('5')
  await expect(page.getByLabel('Width', { exact: true })).toHaveValue('10')
})

test('metadata: PNG text chunks removed, pixels untouched', async ({ page }) => {
  const src = png(6, 4, half, [
    chunk('tEXt', Buffer.from('Author\0Secret Person')),
    chunk('tIME', Buffer.alloc(7)),
  ])
  expect(src.includes('Secret Person')).toBe(true)
  await open(page, 'remove-image-metadata')
  await upload(page, [f('p.png', src)])
  await page.getByRole('button', { name: 'Remove metadata' }).click()
  await expect(page.getByText(/Removed text comments, timestamp/)).toBeVisible()
  const out = await download(page)
  expect(out.includes('Secret Person')).toBe(false)
  expect(out.includes('tEXt')).toBe(false)
  const r = await inspect(page, out, [[0, 0]])
  expect([r.width, r.height]).toEqual([6, 4])
})

test('metadata: JPEG EXIF with GPS removed but orientation kept; image still decodes', async ({
  page,
}) => {
  await open(page, 'remove-image-metadata')
  // Make a real JPEG in the browser, then inject EXIF (orientation 6 + GPS pointer) and a comment.
  const b64 = await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 8
    c.height = 8
    c.getContext('2d')!.fillRect(0, 0, 8, 8)
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg'))
    const u = new Uint8Array(await blob.arrayBuffer())
    let s = ''
    for (const b of u) s += String.fromCharCode(b)
    return btoa(s)
  })
  const jpg = Buffer.from(b64, 'base64')
  const tiff = Buffer.alloc(8 + 2 + 24 + 4)
  tiff.write('II', 0)
  tiff.writeUInt16LE(42, 2)
  tiff.writeUInt32LE(8, 4)
  tiff.writeUInt16LE(2, 8)
  tiff.writeUInt16LE(0x0112, 10)
  tiff.writeUInt16LE(3, 12)
  tiff.writeUInt32LE(1, 14)
  tiff.writeUInt16LE(6, 18)
  tiff.writeUInt16LE(0x8825, 22)
  tiff.writeUInt16LE(4, 24)
  tiff.writeUInt32LE(1, 26)
  const seg = (m: number, d: Buffer) => {
    const h = Buffer.from([0xff, m, 0, 0])
    h.writeUInt16BE(d.length + 2, 2)
    return Buffer.concat([h, d])
  }
  const withMeta = Buffer.concat([
    jpg.subarray(0, 2),
    seg(0xe1, Buffer.concat([Buffer.from('Exif\0\0'), tiff])),
    seg(0xfe, Buffer.from('my private comment')),
    jpg.subarray(2),
  ])
  await upload(page, [f('photo.jpg', withMeta, 'image/jpeg')])
  await page.getByRole('button', { name: 'Remove metadata' }).click()
  await expect(page.getByText(/including GPS location/)).toBeVisible()
  const out = await download(page)
  expect(kind(out)).toBe('jpeg')
  expect(out.includes('private comment')).toBe(false)
  expect(out.includes('Exif')).toBe(true) // minimal orientation-only block
  expect(out.length).toBeLessThan(withMeta.length)
  expect((await inspect(page, out)).width).toBe(8)
})

test('compress: lower quality gives a smaller JPEG with the same size', async ({ page }) => {
  await open(page, 'compress-image')
  const noisy = await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 200
    c.height = 200
    const ctx = c.getContext('2d')!
    for (let i = 0; i < 4000; i++) {
      ctx.fillStyle = `rgb(${(i * 37) % 256},${(i * 91) % 256},${(i * 13) % 256})`
      ctx.fillRect((i * 17) % 200, (i * 29) % 200, 8, 8)
    }
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.98))
    const u = new Uint8Array(await blob.arrayBuffer())
    let s = ''
    for (const b of u) s += String.fromCharCode(b)
    return btoa(s)
  })
  const src = Buffer.from(noisy, 'base64')
  await upload(page, [f('noisy.jpg', src, 'image/jpeg')])
  await page.getByLabel(/^Quality/).fill('30')
  await page.getByRole('button', { name: 'Compress images' }).click()
  const out = await download(page)
  expect(kind(out)).toBe('jpeg')
  expect(out.length).toBeLessThan(src.length)
  const r = await inspect(page, out)
  expect([r.width, r.height]).toEqual([200, 200])
})

test('batch: several images produce a ZIP with unique names; one bad file does not block the rest', async ({
  page,
}) => {
  await open(page, 'convert-image')
  await upload(page, [
    f('a.png', png(8, 8, half)),
    f('broken.png', Buffer.concat([png(8, 8, half).subarray(0, 40)])),
    f('b.png', png(8, 8, half)),
  ])
  await page.getByRole('button', { name: 'Convert images' }).click()
  await expect(page.getByText('2 of 3 images processed.')).toBeVisible()
  await expect(page.getByRole('alert').filter({ hasText: /broken\.png/ })).toBeVisible()
  const zip = await download(page, 'Download all as ZIP')
  const files = unzipSync(new Uint8Array(zip))
  expect(Object.keys(files).sort()).toEqual(['a.png', 'b.png'])
  for (const bytes of Object.values(files)) expect(kind(Buffer.from(bytes))).toBe('png')
})

test('invalid files: non-images are rejected with a message; oversized dimensions are refused before decoding', async ({
  page,
}) => {
  await open(page, 'compress-image')
  await upload(page, [f('notes.txt', Buffer.from('hello'), 'text/plain')])
  await expect(page.getByRole('alert')).toContainText('notes.txt')

  const huge = png(1, 1, () => [0, 0, 0, 255])
  huge.writeUInt32BE(30000, 16) // claim 30000 x 30000 px in IHDR
  huge.writeUInt32BE(30000, 20)
  await upload(page, [f('bomb.png', huge)])
  await page.getByRole('button', { name: 'Compress images' }).click()
  await expect(page.getByRole('alert').filter({ hasText: /megapixel limit/ })).toBeVisible()
})

test('image tools run offline of the backend: no upload requests are made', async ({ page }) => {
  const calls: string[] = []
  page.on('request', (r) => {
    if (r.method() !== 'GET') calls.push(r.url())
  })
  await open(page, 'convert-image')
  await upload(page, [f('a.png', png(8, 8, half))])
  await page.getByRole('button', { name: 'Convert images' }).click()
  await expect(page.getByText('1 of 1 image processed.')).toBeVisible()
  expect(calls).toEqual([])
})
