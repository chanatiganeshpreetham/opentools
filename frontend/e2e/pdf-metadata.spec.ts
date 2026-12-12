import { PDFDocument, PDFName, PDFString } from '@cantoo/pdf-lib'
import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

async function withMeta(): Promise<Buffer> {
  const d = await PDFDocument.create({ updateMetadata: false })
  d.addPage([200, 200])
  const info = d.context.obj({})
  info.set(PDFName.of('Title'), PDFString.of('SECRETTITLE'))
  info.set(PDFName.of('Author'), PDFString.of('SECRETAUTHOR'))
  d.context.trailerInfo.Info = d.context.register(info)
  d.catalog.set(
    PDFName.of('Metadata'),
    d.context.register(d.context.stream('<x>SECRETXMP</x>', { Type: 'Metadata', Subtype: 'XML' })),
  )
  return Buffer.from(await d.save({ useObjectStreams: false }))
}
async function download(page: Page, name: RegExp) {
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name }).click(),
  ])
  return readFileSync((await dl.path()) as string).toString('latin1')
}

test('pdf metadata: shows what is inside, then removes everything from the bytes', async ({
  page,
}) => {
  await page.goto('/tools/pdf-metadata')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'm.pdf', mimeType: 'application/pdf', buffer: await withMeta() })
  await expect(page.getByText('XMP metadata packet: yes')).toBeVisible()
  await expect(page.getByLabel('Author')).toHaveValue('SECRETAUTHOR')
  await page.getByRole('button', { name: 'Remove all metadata' }).click()
  await expect(page.getByText(/Removed: Document information/)).toBeVisible()
  const out = await download(page, /Download m-clean\.pdf/)
  expect(out).not.toContain('SECRET')
  expect(out).not.toContain('/Info')
  expect(out).not.toContain('/Metadata')
  expect(out.startsWith('%PDF')).toBe(true)
})

test('pdf metadata: edit a field and drop the XMP packet', async ({ page }) => {
  await page.goto('/tools/pdf-metadata')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'm.pdf', mimeType: 'application/pdf', buffer: await withMeta() })
  await page.getByLabel('Author').fill('')
  await page.getByLabel('Title', { exact: true }).fill('Plain title')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('2 fields changed; XMP packet removed.')).toBeVisible()
  const out = await download(page, /Download m-edited\.pdf/)
  expect(out).not.toContain('SECRETAUTHOR')
  expect(out).not.toContain('SECRETXMP')
})

test('pdf metadata: a non-PDF is refused with a message', async ({ page }) => {
  await page.goto('/tools/pdf-metadata')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'x.pdf', mimeType: 'application/pdf', buffer: Buffer.from('hello') })
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText(/PDF/)
})
