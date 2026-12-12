import { expect, test } from '@playwright/test'
import { PDFDocument } from '@cantoo/pdf-lib'

test('HTML entities decode and encode', async ({ page }) => {
  await page.goto('/tools/html-entities')
  await page.getByLabel('Direction').selectOption('decode')
  await page.getByLabel('Input').fill('&lt;b&gt; &copy 2024 &#x1F600; &nosuch;')
  await expect(page.getByLabel('Output')).toHaveValue('<b> © 2024 😀 &nosuch;')
  await expect(page.getByText('1 reference(s) were not valid')).toBeVisible()
})

test('Unicode inspector counts code points, graphemes and flags bytes', async ({ page }) => {
  await page.goto('/tools/unicode-inspector')
  await page.getByLabel('Text', { exact: true }).fill('é😀')
  await expect(page.getByTestId('uni-summary')).toContainText(
    '2 code point(s), 2 visible character(s), 3 UTF-16 unit(s), 6 byte(s)',
  )
  await expect(page.getByRole('cell', { name: 'F0 9F 98 80' })).toBeVisible()
})

test('file checksum verifies a file and flags a mismatch', async ({ page }) => {
  await page.goto('/tools/file-checksum')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'abc.txt', mimeType: 'text/plain', buffer: Buffer.from('abc') })
  await page
    .getByLabel('Checksum published by the source')
    .fill('BA7816BF 8F01CFEA 414140DE 5DAE2223 B00361A3 96177A9C B410FF61 F20015AD')
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page.getByTestId('verdict')).toContainText('Match')
  await page
    .getByLabel('Checksum published by the source')
    .fill('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ae')
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page.getByTestId('verdict')).toContainText('No match')
})

test('loan calculator shows the textbook payment and a schedule that ends at zero', async ({
  page,
}) => {
  await page.goto('/tools/loan-calculator')
  await page.getByLabel('Amount borrowed').fill('200000')
  await page.getByLabel('Interest rate per year (%)').fill('6')
  await expect(page.getByTestId('loan-payment')).toHaveText('1199.10')
  await page.getByRole('button', { name: /Show all 360 rows/ }).click()
  await expect(page.locator('tbody tr').last().locator('td').last()).toHaveText('0.00')
  await page.getByLabel('Amount borrowed').fill('0')
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText('more than zero')
})

test('PDF watermark stamps the chosen pages and refuses unsupported characters', async ({
  page,
}) => {
  const d = await PDFDocument.create()
  d.addPage([300, 400])
  d.addPage([300, 400])
  await page.goto('/tools/pdf-watermark')
  await page.locator('input[type=file]').setInputFiles({
    name: 'a.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await d.save()),
  })
  await page.getByLabel('Text to stamp').fill('草稿')
  await page.getByRole('button', { name: 'Add watermark' }).click()
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText('cannot draw')
  await page.getByLabel('Text to stamp').fill('DRAFT')
  await page.getByLabel('Size (points)').fill('40')
  await page.getByLabel('Pages (leave empty for all)').fill('2')
  await page.getByRole('button', { name: 'Add watermark' }).click()
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /^Download / }).click(),
  ])
  const out = await PDFDocument.load(
    await (await import('node:fs/promises')).readFile((await dl.path()) as string),
  )
  expect(out.getPageCount()).toBe(2)
  const size = (i: number) => (out.getPage(i).node.Contents() ? 1 : 0)
  expect(size(0)).toBe(0) // page 1 was not selected, so it is untouched
  expect(size(1)).toBe(1)
})

for (const id of [
  'html-entities',
  'unicode-inspector',
  'file-checksum',
  'loan-calculator',
  'pdf-watermark',
  'watermark-image',
  'exif-viewer',
  'image-palette',
]) {
  test(`${id} has one h1 and no horizontal overflow at 360px`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await page.goto(`/tools/${id}`)
    await expect(page.locator('h1')).toHaveCount(1)
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(over).toBeLessThanOrEqual(0)
  })
}
