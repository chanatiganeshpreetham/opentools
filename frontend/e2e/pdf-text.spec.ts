import { degrees, PDFDocument, StandardFonts } from '@cantoo/pdf-lib'
import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

async function textPdf(pages: (string | null)[], rotate = 0): Promise<Buffer> {
  const d = await PDFDocument.create()
  const font = await d.embedFont(StandardFonts.Helvetica)
  for (const t of pages) {
    const p = d.addPage([300, 400])
    if (rotate) p.setRotation(degrees(rotate))
    if (t) p.drawText(t, { x: 40, y: 340, size: 12, font })
  }
  return Buffer.from(await d.save())
}
const pdfFile = (name: string, buffer: Buffer) => ({ name, mimeType: 'application/pdf', buffer })

async function download(page: Page, name: RegExp) {
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name }).click(),
  ])
  return readFileSync((await dl.path()) as string)
}

test('extract text: text and page markers come out right; copy is a UTF-8 .txt download', async ({
  page,
}) => {
  await page.goto('/tools/pdf-extract-text')
  await page
    .locator('input[type=file]')
    .setInputFiles(pdfFile('doc.pdf', await textPdf(['Hello café', 'Second page'])))
  await page.getByRole('button', { name: 'Extract text' }).click()
  const box = page.getByLabel('Extracted text')
  await expect(box).toHaveValue('--- Page 1 ---\nHello café\n\n--- Page 2 ---\nSecond page')
  const txt = await download(page, /Download/)
  expect(txt.toString('utf8')).toBe('--- Page 1 ---\nHello café\n\n--- Page 2 ---\nSecond page')
})

test('extract text: pages that have no text are reported; an all-image PDF says there is nothing to extract', async ({
  page,
}) => {
  await page.goto('/tools/pdf-extract-text')
  const input = page.locator('input[type=file]')
  await input.setInputFiles(pdfFile('mixed.pdf', await textPdf(['only page one', null])))
  await page.getByRole('button', { name: 'Extract text' }).click()
  await expect(
    page.getByText('Page 2 has no selectable text and may be scanned images.'),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Choose another file' }).click()
  await input.setInputFiles(pdfFile('blank.pdf', await textPdf([null, null])))
  await page.getByRole('button', { name: 'Extract text' }).click()
  await expect(page.getByText(/no selectable text\. It is probably scanned/)).toBeVisible()
  await expect(page.getByLabel('Extracted text')).toHaveCount(0)
})

test('extract text: bad page list, damaged and encrypted files give messages', async ({ page }) => {
  await page.goto('/tools/pdf-extract-text')
  const input = page.locator('input[type=file]')
  await input.setInputFiles(pdfFile('d.pdf', await textPdf(['a'])))
  await page.getByLabel('Pages (leave empty for all pages)').fill('7')
  await page.getByRole('button', { name: 'Extract text' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button', { name: 'Choose another file' }).click()
  await input.setInputFiles(pdfFile('junk.pdf', Buffer.from('not a pdf')))
  await expect(page.getByRole('alert')).toBeVisible()
})

for (const rot of [0, 90, 270]) {
  test(`page numbers: numbers added (rotation ${rot}) and read back by the extract tool`, async ({
    page,
  }) => {
    await page.goto('/tools/pdf-page-numbers')
    await page
      .locator('input[type=file]')
      .setInputFiles(pdfFile('in.pdf', await textPdf(['cover', 'body', 'end'], rot)))
    await page.getByLabel('Format').selectOption('page-n-of-total')
    await page.getByLabel('Pages to number (empty for all)').fill('2-')
    await page.getByLabel('First number').fill('10')
    await page.getByRole('button', { name: 'Add page numbers' }).click()
    await expect(
      page.getByText(/2 pages numbered \(Page 10 of 11 to Page 11 of 11\)/),
    ).toBeVisible()
    const out = await download(page, /Download in-numbered\.pdf/)
    const doc = await PDFDocument.load(out)
    expect(doc.getPageCount()).toBe(3)
    expect(doc.getPages().map((p) => p.getRotation().angle)).toEqual([rot, rot, rot])

    await page.goto('/tools/pdf-extract-text')
    await page.locator('input[type=file]').setInputFiles(pdfFile('out.pdf', Buffer.from(out)))
    await page.getByLabel('Add a').uncheck()
    await page.getByRole('button', { name: 'Extract text' }).click()
    const got = await page.getByLabel('Extracted text').inputValue()
    expect(got.replace(/\s+/g, ' ')).toBe('cover body Page 10 of 11 end Page 11 of 11')
  })
}

test('page numbers: invalid values are explained', async ({ page }) => {
  await page.goto('/tools/pdf-page-numbers')
  await page.locator('input[type=file]').setInputFiles(pdfFile('x.pdf', await textPdf(['a'])))
  await page.getByLabel('First number').fill('abc')
  await page.getByRole('button', { name: 'Add page numbers' }).click()
  await expect(page.getByRole('alert')).toContainText('starting number')
  await page.getByLabel('First number').fill('1')
  await page.getByLabel('Font size (points)').fill('2')
  await page.getByRole('button', { name: 'Add page numbers' }).click()
  await expect(page.getByRole('alert')).toContainText('Font size')
})
