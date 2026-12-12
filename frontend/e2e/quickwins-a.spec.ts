import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib'
import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

async function download(page: Page, name: RegExp) {
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name }).click(),
  ])
  return readFileSync((await dl.path()) as string)
}

// 1x1 white PNG
const PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const PNG = Buffer.from(PNG_B64, 'base64')

test('image to Base64: data URI is exact, other wrappers work, and it decodes back to the same bytes', async ({
  page,
}) => {
  await page.goto('/tools/image-to-base64')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: PNG })
  const box = page.getByLabel('Result', { exact: true })
  await expect(box).toHaveValue(`data:image/png;base64,${PNG_B64}`)
  await page.getByLabel('Output').selectOption('css')
  await expect(box).toHaveValue(`url("data:image/png;base64,${PNG_B64}")`)
  await page.getByLabel('Output').selectOption('base64')
  await expect(box).toHaveValue(PNG_B64)

  await page.getByLabel('Direction').selectOption('from')
  await page.getByLabel('Base64 text or data URI').fill(`data:image/png;base64,${PNG_B64}`)
  await expect(page.getByText('Decoded a image/png image')).toBeVisible()
  const bytes = await download(page, /Download image\.png/)
  expect(bytes.equals(PNG)).toBe(true)

  await page.getByLabel('Base64 text or data URI').fill('aGVsbG8=')
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText(
    'not a recognised image',
  )
})

test('image to Base64: a text file is refused by its contents, not its name', async ({ page }) => {
  await page.goto('/tools/image-to-base64')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('not an image') })
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText(
    'not a recognised image',
  )
})

const RED_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="#ff0000"/></svg>'

test('SVG to PNG: size, colour and transparency are right in the downloaded PNG', async ({
  page,
}) => {
  await page.goto('/tools/svg-to-png')
  await page.getByLabel(/SVG code/).fill(RED_SVG)
  await page.getByLabel('Scale').selectOption('2')
  await expect(page.getByText('PNG ready: 80 × 40 pixels')).toBeVisible()
  const png = await download(page, /Download image\.png/)
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  expect(png.readUInt32BE(16)).toBe(80)
  expect(png.readUInt32BE(20)).toBe(40)
  // decode the downloaded file in the page and read pixels
  const px = await page.evaluate(async (b64) => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const ctx = c.getContext('2d') as CanvasRenderingContext2D
    ctx.drawImage(img, 0, 0)
    return [Array.from(ctx.getImageData(40, 20, 1, 1).data), c.width, c.height]
  }, png.toString('base64'))
  expect(px).toEqual([[255, 0, 0, 255], 80, 40])
  // transparent background: an SVG with a hole shows alpha 0 there
  await page
    .getByLabel(/SVG code/)
    .fill(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="5" height="10" fill="#00f"/></svg>',
    )
  await page.getByLabel('Scale').selectOption('1')
  await expect(page.getByText('PNG ready: 10 × 10 pixels')).toBeVisible()
  const png2 = await download(page, /Download image\.png/)
  const alpha = await page.evaluate(async (b64) => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = 10
    c.height = 10
    const ctx = c.getContext('2d') as CanvasRenderingContext2D
    ctx.drawImage(img, 0, 0)
    return [ctx.getImageData(2, 5, 1, 1).data[3], ctx.getImageData(8, 5, 1, 1).data[3]]
  }, png2.toString('base64'))
  expect(alpha).toEqual([255, 0])
  await page.getByLabel('Background').selectOption('white')
  const png3 = await download(page, /Download image\.png/)
  const white = await page.evaluate(async (b64) => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = 10
    c.height = 10
    const ctx = c.getContext('2d') as CanvasRenderingContext2D
    ctx.drawImage(img, 0, 0)
    return Array.from(ctx.getImageData(8, 5, 1, 1).data)
  }, png3.toString('base64'))
  expect(white).toEqual([255, 255, 255, 255])
})

test('SVG to PNG: scripts never run, outside references are refused and nothing is requested', async ({
  page,
}) => {
  const requested: string[] = []
  page.on('request', (r) => requested.push(r.url()))
  await page.goto('/tools/svg-to-png')
  await page
    .getByLabel(/SVG code/)
    .fill(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" onload="window.__pwned=1"><script>window.__pwned=2</script><rect width="10" height="10"/></svg>',
    )
  await expect(page.getByText('PNG ready')).toBeVisible()
  await expect(page.getByText('Scripts and event handlers were removed')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBe(
    undefined,
  )
  await page
    .getByLabel(/SVG code/)
    .fill(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><image href="https://tracker.example.test/x.png" width="10" height="10"/></svg>',
    )
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText(
    'outside file or address',
  )
  await page.getByLabel(/SVG code/).fill('<svg width="10"')
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText(/SVG/)
  await page.getByLabel(/SVG code/).fill('<html></html>')
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText(
    'does not look like an SVG',
  )
  expect(requested.filter((u) => u.includes('tracker.example.test'))).toEqual([])
})

async function textPdf(pages: (string | null)[]): Promise<Buffer> {
  const d = await PDFDocument.create()
  const font = await d.embedFont(StandardFonts.Helvetica)
  for (const t of pages) {
    const p = d.addPage([300, 400])
    if (t) p.drawText(t, { x: 40, y: 340, size: 12, font })
  }
  return Buffer.from(await d.save())
}
const pdfFile = (name: string, buffer: Buffer) => ({ name, mimeType: 'application/pdf', buffer })

async function loadPair(page: Page, a: [string, Buffer], b: [string, Buffer]) {
  const input = page.locator('input[type=file]').first()
  await input.setInputFiles(pdfFile(a[0], a[1]))
  await expect(page.getByText(a[0], { exact: false }).first()).toBeVisible()
  await expect(page.getByText(/\d+ pages?/).first()).toBeVisible()
  await page.locator('input[type=file]').first().setInputFiles(pdfFile(b[0], b[1]))
  await expect(page.getByText(b[0], { exact: false }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Compare text' })).toBeVisible()
}

test('compare PDFs: a changed figure is found on the right pages; identical and scanned cases are honest', async ({
  page,
}) => {
  await page.goto('/tools/compare-pdfs')
  await loadPair(
    page,
    ['a.pdf', await textPdf(['Invoice 1001', 'Total: 40.00'])],
    ['b.pdf', await textPdf(['Invoice 1001', 'Total: 45.00'])],
  )
  await page.getByRole('button', { name: 'Compare text' }).click()
  await expect(page.getByTestId('cmp-summary')).toHaveText('1 line added, 1 removed, 1 unchanged.')
  await expect(page.getByText('Removed from page 2 of the first PDF.')).toBeVisible()
  await expect(page.locator('tr[data-diff=del]')).toContainText('Total: 40.00')
  await expect(page.locator('tr[data-diff=add]')).toContainText('Total: 45.00')
  const report = (await download(page, /Download differences/)).toString('utf8')
  expect(report).toContain('- [A p.2] Total: 40.00')
  expect(report).toContain('+ [B p.2] Total: 45.00')

  await page.getByRole('button', { name: 'Choose other files' }).click()
  await loadPair(
    page,
    ['a.pdf', await textPdf(['Same words', 'here'])],
    ['b.pdf', await textPdf(['Same words', 'here'])],
  )
  await page.getByRole('button', { name: 'Compare text' }).click()
  await expect(page.getByText('No differences in the extracted text.')).toBeVisible()
  await expect(page.getByText('Images, colours, fonts')).toBeVisible()

  await page.getByRole('button', { name: 'Choose other files' }).click()
  await loadPair(
    page,
    ['s1.pdf', await textPdf([null, null])],
    ['s2.pdf', await textPdf([null, null])],
  )
  await page.getByRole('button', { name: 'Compare text' }).click()
  await expect(page.getByText(/no OCR/).first()).toBeVisible()
})

test('compare PDFs: a damaged file is rejected with a message', async ({ page }) => {
  await page.goto('/tools/compare-pdfs')
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles(pdfFile('bad.pdf', Buffer.from('not a pdf')))
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText('PDF')
})

test('QR presets: each preset is read back by the QR reader with the spec-escaped payload', async ({
  page,
}) => {
  const readBack = async (png: Buffer) => {
    await page.goto('/tools/qr-reader')
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'q.png', mimeType: 'image/png', buffer: png })
    return page.getByLabel('Text in the QR code').inputValue()
  }
  const kind = async (value: string) => {
    await page.goto('/tools/qr-generator')
    await page.getByLabel('What to put in the code').selectOption(value)
  }

  await kind('mailto')
  await page.getByLabel(/^To /).fill('a@example.com, b@example.org')
  await page.getByLabel('Subject (optional)').fill('Hi & bye')
  await page.getByLabel('Message (optional)').fill('Line 1\nLine 2')
  let png = await download(page, /Download PNG/)
  expect(await readBack(png)).toBe(
    'mailto:a@example.com,b@example.org?subject=Hi%20%26%20bye&body=Line%201%0D%0ALine%202',
  )

  await kind('vcard')
  await page.getByLabel('First name').fill('Zoë')
  await page.getByLabel('Last name').fill('Smith, Jr')
  await page.getByLabel('Mobile phone').fill('+44 7700 900123')
  await page.getByLabel('Email').fill('zoe@example.com')
  png = await download(page, /Download PNG/)
  const card = await readBack(png)
  expect(card.replace(/\r\n/g, '\n')).toBe(
    'BEGIN:VCARD\nVERSION:3.0\nN:Smith\\, Jr;Zoë;;;\nFN:Zoë Smith\\, Jr\nTEL;TYPE=CELL:+44 7700 900123\nEMAIL;TYPE=INTERNET:zoe@example.com\nEND:VCARD',
  )

  await kind('tel')
  await page.getByLabel('Phone number').fill('+1 (555) 010-0100')
  png = await download(page, /Download PNG/)
  expect(await readBack(png)).toBe('tel:+15550100100')

  await kind('sms')
  await page.getByLabel('Phone number').fill('+15551234567')
  await page.getByLabel('Message (optional)').fill('Café at 5?')
  png = await download(page, /Download PNG/)
  expect(await readBack(png)).toBe('sms:+15551234567?body=Caf%C3%A9%20at%205%3F')

  await kind('geo')
  await page.getByLabel('Latitude').fill('48.8584')
  await page.getByLabel('Longitude').fill('2.2945')
  png = await download(page, /Download PNG/)
  expect(await readBack(png)).toBe('geo:48.8584,2.2945')

  await kind('url')
  await page.getByLabel('Web address').fill('example.com/a b'.replace(' ', '%20'))
  png = await download(page, /Download PNG/)
  expect(await readBack(png)).toBe('https://example.com/a%20b')
})

test('QR presets: invalid values are explained and no code is shown', async ({ page }) => {
  await page.goto('/tools/qr-generator')
  const alert = page.getByRole('alert').filter({ hasText: /./ })
  await page.getByLabel('What to put in the code').selectOption('geo')
  await page.getByLabel('Latitude').fill('95')
  await page.getByLabel('Longitude').fill('2')
  await expect(alert).toContainText('Latitude must be between -90 and 90')
  await expect(page.getByRole('img', { name: 'Generated QR code' })).toHaveCount(0)
  await page.getByLabel('What to put in the code').selectOption('url')
  await page.getByLabel('Web address').fill('javascript:alert(1)')
  await expect(alert).toContainText('Only http')
  await page.getByLabel('What to put in the code').selectOption('tel')
  await page.getByLabel('Phone number').fill('abc')
  await expect(alert).toContainText('can only contain digits')
})
