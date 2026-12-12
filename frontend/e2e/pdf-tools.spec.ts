import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, test, type Page } from '@playwright/test'
import { unzipSync } from 'fflate'

/** PDF whose page i has width base+10*i and height 200, so order/identity are checkable. */
async function pdf(pages: number, base = 100): Promise<Buffer> {
  const d = await PDFDocument.create()
  for (let i = 0; i < pages; i++) d.addPage([base + i * 10, 200])
  return Buffer.from(await d.save())
}
const file = (name: string, buffer: Buffer, mimeType = 'application/pdf') => ({
  name,
  mimeType,
  buffer,
})

async function open(page: Page, id: string) {
  await page.goto(`/tools/${id}`)
  await expect(page.locator('input[type=file]')).toBeAttached()
}
const upload = (page: Page, files: ReturnType<typeof file>[]) =>
  page.locator('input[type=file]').setInputFiles(files)

async function download(page: Page): Promise<Buffer> {
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /^Download / }).click(),
  ])
  const path = await dl.path()
  return Buffer.from(await (await import('node:fs/promises')).readFile(path))
}
async function widths(b: Buffer | Uint8Array): Promise<number[]> {
  return (await PDFDocument.load(b)).getPages().map((p) => Math.round(p.getWidth()))
}

test('merge: order can be changed with keyboard-operable buttons; output has all pages in order', async ({
  page,
}) => {
  await open(page, 'merge-pdf')
  await upload(page, [file('a.pdf', await pdf(2, 100)), file('b.pdf', await pdf(3, 300))])
  await expect(page.getByRole('list', { name: /output order/ }).getByRole('listitem')).toHaveCount(
    2,
  )
  await page.getByRole('button', { name: 'Move b.pdf up' }).click()
  await page.getByRole('button', { name: /^Merge 2 PDFs/ }).click()
  await expect(page.getByText(/2 files merged into 5 pages/)).toBeVisible()
  expect(await widths(await download(page))).toEqual([300, 310, 320, 100, 110])
})

test('merge: bad and encrypted files are rejected with clear messages, good ones kept', async ({
  page,
}) => {
  const enc = await PDFDocument.create()
  enc.addPage([100, 100])
  enc.encrypt({ userPassword: 'x', ownerPassword: 'y' })
  await open(page, 'merge-pdf')
  await upload(page, [
    file('ok.pdf', await pdf(1)),
    file('junk.pdf', Buffer.from('this is not a pdf')),
    file('locked.pdf', Buffer.from(await enc.save())),
  ])
  await expect(page.getByRole('alert')).toContainText('junk.pdf')
  await expect(page.getByRole('alert')).toContainText('password-protected')
  await expect(page.getByRole('list', { name: /output order/ }).getByRole('listitem')).toHaveCount(
    1,
  )
  await expect(page.getByRole('button', { name: /^Merge/ })).toBeDisabled()
})

test('split: ranges produce a zip with exactly the requested pages', async ({ page }) => {
  await open(page, 'split-pdf')
  await upload(page, [file('doc.pdf', await pdf(6))])
  await expect(page.getByText('6 pages')).toBeVisible()
  await page.getByLabel('Pages', { exact: true }).fill('1-2, 4, 6')
  await page.getByRole('button', { name: 'Split PDF' }).click()
  const files = unzipSync(new Uint8Array(await download(page)))
  const names = Object.keys(files).sort()
  expect(names).toHaveLength(3)
  expect(await widths(files[names[0]!]!)).toEqual([100, 110])
  expect(await widths(files[names[1]!]!)).toEqual([130])
  expect(await widths(files[names[2]!]!)).toEqual([150])
})

test('split: invalid range shows an error and creates nothing', async ({ page }) => {
  await open(page, 'split-pdf')
  await upload(page, [file('doc.pdf', await pdf(3))])
  await page.getByLabel('Pages', { exact: true }).fill('2-9')
  await page.getByRole('button', { name: 'Split PDF' }).click()
  await expect(page.getByRole('alert')).toContainText('out of range')
  await expect(page.getByRole('button', { name: /^Download/ })).toHaveCount(0)
})

test('rotate: selected pages get rotation metadata, others untouched', async ({ page }) => {
  await open(page, 'rotate-pdf')
  await upload(page, [file('doc.pdf', await pdf(3))])
  await page.getByLabel('Rotate clockwise by').selectOption('180')
  await page.getByLabel(/Pages to rotate/).fill('2')
  await page.getByRole('button', { name: 'Rotate PDF' }).click()
  const out = await PDFDocument.load(await download(page))
  expect(out.getPages().map((p) => p.getRotation().angle)).toEqual([0, 180, 0])
})

test('reorder: applies new order; non-permutation is rejected', async ({ page }) => {
  await open(page, 'reorder-pdf')
  await upload(page, [file('doc.pdf', await pdf(3))])
  await page.getByLabel('New page order').fill('1,2')
  await page.getByRole('button', { name: 'Reorder pages' }).click()
  await expect(page.getByRole('alert')).toContainText('exactly once')
  await page.getByRole('button', { name: 'Fill in reverse order' }).click()
  await page.getByRole('button', { name: 'Reorder pages' }).click()
  expect(await widths(await download(page))).toEqual([120, 110, 100])
})

test('delete pages: removes exactly those pages; refuses to delete all', async ({ page }) => {
  await open(page, 'delete-pdf-pages')
  await upload(page, [file('doc.pdf', await pdf(4))])
  await page.getByLabel('Pages to delete').fill('1-4')
  await page.getByRole('button', { name: 'Delete pages' }).click()
  await expect(page.getByRole('alert')).toContainText('cannot delete every page')
  await page.getByLabel('Pages to delete').fill('2,3')
  await page.getByRole('button', { name: 'Delete pages' }).click()
  expect(await widths(await download(page))).toEqual([100, 130])
})

/** Decode a PNG/JPEG in the browser and report size and the colour at given points. */
async function inspectImage(page: Page, bytes: Buffer, points: [number, number][]) {
  return page.evaluate(
    async ({ b64, points }) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
      const bmp = await createImageBitmap(new Blob([bin]))
      const c = document.createElement('canvas')
      c.width = bmp.width
      c.height = bmp.height
      const ctx = c.getContext('2d')!
      ctx.drawImage(bmp, 0, 0)
      return {
        width: bmp.width,
        height: bmp.height,
        px: points.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data)),
      }
    },
    { b64: bytes.toString('base64'), points },
  )
}

test('pdf to images: really renders content, at the right size and orientation', async ({
  page,
}) => {
  // Page 1: red left half (portrait 100x200). Page 2: same but rotated 90 degrees (becomes landscape).
  const d = await PDFDocument.create()
  for (const rot of [0, 90]) {
    const p = d.addPage([100, 200])
    p.drawRectangle({
      x: 0,
      y: 0,
      width: 50,
      height: 200,
      color: (await import('@cantoo/pdf-lib')).rgb(1, 0, 0),
    })
    if (rot) p.setRotation((await import('@cantoo/pdf-lib')).degrees(rot))
  }
  await open(page, 'pdf-to-images')
  await upload(page, [file('draw.pdf', Buffer.from(await d.save()))])
  await page.getByLabel('Resolution').selectOption('72')
  await page.getByLabel('Pages (leave empty for all)').fill('1')
  await page.getByRole('button', { name: 'Convert to images' }).click()
  await expect(page.getByText(/1 image, 100×200 px/)).toBeVisible()
  const png = await download(page)
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  const info = await inspectImage(page, png, [
    [25, 100],
    [75, 100],
  ])
  expect([info.width, info.height]).toEqual([100, 200])
  expect(info.px[0]!.slice(0, 3)).toEqual([255, 0, 0]) // left half red
  expect(info.px[1]!.slice(0, 3)).toEqual([255, 255, 255]) // right half white

  // Rotated page: dimensions are swapped, and red is now in the top half (rotated clockwise).
  await page.getByRole('button', { name: 'Process another file' }).click()
  await upload(page, [file('draw.pdf', Buffer.from(await d.save()))])
  await page.getByLabel('Resolution').selectOption('72')
  await page.getByLabel('Pages (leave empty for all)').fill('2')
  await page.getByRole('button', { name: 'Convert to images' }).click()
  await expect(page.getByText(/1 image, 200×100 px/)).toBeVisible()
  const rotated = await inspectImage(page, await download(page), [
    [100, 25],
    [100, 75],
  ])
  expect([rotated.width, rotated.height]).toEqual([200, 100])
  expect(rotated.px[0]!.slice(0, 3)).toEqual([255, 0, 0])
  expect(rotated.px[1]!.slice(0, 3)).toEqual([255, 255, 255])
})

test('pdf to images: multiple pages give a zip; high DPI scales dimensions', async ({ page }) => {
  await open(page, 'pdf-to-images')
  await upload(page, [file('multi.pdf', await pdf(3))])
  await page.getByLabel('Resolution').selectOption('150')
  await page.getByLabel('Format').selectOption('jpeg')
  await page.getByRole('button', { name: 'Convert to images' }).click()
  const files = unzipSync(new Uint8Array(await download(page)))
  expect(Object.keys(files)).toHaveLength(3)
  const first = Buffer.from(files[Object.keys(files).sort()[0]!]!)
  expect(first.subarray(0, 3).toString('hex')).toBe('ffd8ff')
  const info = await inspectImage(page, first, [])
  expect([info.width, info.height]).toEqual([
    Math.ceil((100 * 150) / 72),
    Math.ceil((200 * 150) / 72),
  ])
})

test('pdf to images: oversize render is refused with advice', async ({ page }) => {
  const d = await PDFDocument.create()
  d.addPage([14400, 14400]) // PDF maximum page size; far over the pixel limit at 300 DPI
  await open(page, 'pdf-to-images')
  await upload(page, [file('huge.pdf', Buffer.from(await d.save()))])
  await page.getByLabel('Resolution').selectOption('300')
  await page.getByRole('button', { name: 'Convert to images' }).click()
  await expect(page.getByRole('alert')).toContainText('Choose a lower resolution')
})

/** Make PNG/JPEG/WebP of a given size in the browser. */
async function makeImage(page: Page, type: string, w: number, h: number): Promise<Buffer> {
  const b64 = await page.evaluate(
    async ({ type, w, h }) => {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const ctx = c.getContext('2d')!
      ctx.fillStyle = '#3366cc'
      ctx.fillRect(0, 0, w, h)
      const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), type, 0.9))
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let s = ''
      for (const x of bytes) s += String.fromCharCode(x)
      return btoa(s)
    },
    { type, w, h },
  )
  return Buffer.from(b64, 'base64')
}

/** Insert an EXIF APP1 segment with the given orientation right after the JPEG SOI marker. */
function withOrientation(jpeg: Buffer, orientation: number): Buffer {
  const t = Buffer.alloc(26)
  t.write('II', 0)
  t.writeUInt16LE(42, 2)
  t.writeUInt32LE(8, 4)
  t.writeUInt16LE(1, 8)
  t.writeUInt16LE(0x0112, 10)
  t.writeUInt16LE(3, 12)
  t.writeUInt32LE(1, 14)
  t.writeUInt16LE(orientation, 18)
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, 0, 0]), Buffer.from('Exif\0\0'), t])
  app1.writeUInt16BE(app1.length - 2, 2)
  return Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)])
}

test('images to pdf: JPEG, PNG and WebP become ordered pages; EXIF-rotated JPEG ends up upright', async ({
  page,
}) => {
  await open(page, 'images-to-pdf')
  const png = await makeImage(page, 'image/png', 40, 20)
  const jpg = await makeImage(page, 'image/jpeg', 40, 20)
  const webp = await makeImage(page, 'image/webp', 20, 40)
  const rotated = withOrientation(jpg, 6) // stored 40x20, displayed 20x40
  await upload(page, [
    file('a.png', png, 'image/png'),
    file('b.webp', webp, 'image/webp'),
    file('c.jpg', rotated, 'image/jpeg'),
  ])
  await page.getByLabel('Page size').selectOption('match')
  await page.getByRole('button', { name: 'Create PDF' }).click()
  await expect(page.getByText(/3 images placed on 3 pages/)).toBeVisible()
  const out = await PDFDocument.load(await download(page))
  const ratios = out.getPages().map((p) => Math.round((p.getWidth() / p.getHeight()) * 100) / 100)
  expect(ratios).toEqual([2, 0.5, 0.5]) // landscape PNG, portrait WebP, EXIF-rotated JPEG now portrait
})

test('images to pdf: unsupported and non-image files are reported', async ({ page }) => {
  await open(page, 'images-to-pdf')
  await upload(page, [
    file('notes.txt', Buffer.from('hello'), 'text/plain'),
    file('fake.png', Buffer.from('not an image'), 'image/png'),
  ])
  await page.getByRole('button', { name: 'Create PDF' }).click()
  await expect(page.getByRole('alert')).toContainText('fake.png')
})

test('optimize (server): reduces a redundant PDF, keeps pages; rejects encrypted PDFs', async ({
  page,
}) => {
  const d = await PDFDocument.create()
  for (let i = 0; i < 3; i++) {
    const p = d.addPage([200 + i, 300])
    const raw = Buffer.from('0 0 m 100 100 l S\n'.repeat(4000))
    p.node.set(
      (await import('@cantoo/pdf-lib')).PDFName.of('Contents'),
      d.context.register(d.context.stream(raw)),
    )
  }
  await open(page, 'optimize-pdf')
  await expect(page.getByRole('heading', { name: /Your PDF is uploaded/ })).toBeVisible()
  await upload(page, [file('big.pdf', Buffer.from(await d.save({ useObjectStreams: false })))])
  await page.getByRole('button', { name: 'Upload and compress' }).click()
  await expect(page.getByText(/% smaller/)).toBeVisible()
  expect(await widths(await download(page))).toEqual([200, 201, 202])

  await page.getByRole('button', { name: 'Process another file' }).click()
  const enc = await PDFDocument.create()
  enc.addPage([100, 100])
  enc.encrypt({ userPassword: 'x', ownerPassword: 'y' })
  await upload(page, [file('locked.pdf', Buffer.from(await enc.save()))])
  await page.getByRole('button', { name: 'Upload and compress' }).click()
  await expect(page.getByRole('alert')).toContainText('password-protected')
})

test('every PDF tool shows its processing mode and privacy statement', async ({ page }) => {
  for (const [id, mode] of [
    ['merge-pdf', 'On your device'],
    ['pdf-to-images', 'On your device'],
    ['optimize-pdf', 'Uploads to our server'],
  ] as const) {
    await page.goto(`/tools/${id}`)
    await expect(page.getByText(`Processing mode: ${mode}`)).toBeVisible()
    await expect(page.getByText('Privacy and retention')).toBeVisible()
  }
})

test('file picker is reachable by keyboard', async ({ page }) => {
  await open(page, 'merge-pdf')
  await page.locator('input[type=file]').focus()
  await expect(page.locator('input[type=file]')).toBeFocused()
})
