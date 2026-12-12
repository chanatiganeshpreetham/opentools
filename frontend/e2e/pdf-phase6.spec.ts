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

async function heavy(pages: number): Promise<Buffer> {
  const d = await PDFDocument.create()
  for (let i = 0; i < pages; i++) {
    const p = d.addPage([100 + i, 200])
    const junk = new Uint8Array(40_000)
    let s = 7 + i
    for (let k = 0; k < junk.length; k++) {
      s = (s * 1103515245 + 12345) & 0x7fffffff
      junk[k] = s >> 16
    }
    p.node.set(d.context.obj('Junk'), d.context.register(d.context.stream(junk)))
  }
  return Buffer.from(await d.save())
}

test('split by size: every part is under the limit and all pages are kept in order', async ({
  page,
}) => {
  await open(page, 'split-pdf')
  await upload(page, [file('big.pdf', await heavy(6))])
  await page.getByLabel('Parts no larger than a size').check()
  await page.getByLabel('Largest part (MB)').fill('0.1')
  await page.getByRole('button', { name: 'Split PDF' }).click()
  const zip = unzipSync(new Uint8Array(await download(page)))
  const names = Object.keys(zip).sort()
  expect(names.length).toBeGreaterThan(1)
  const all: number[] = []
  for (const n of names) {
    expect((zip[n] as Uint8Array).length).toBeLessThanOrEqual(0.1 * 1024 * 1024)
    all.push(...(await widths(zip[n] as Uint8Array)))
  }
  expect(all).toEqual([100, 101, 102, 103, 104, 105])
})

test('crop PDF sets a smaller visible area and keeps the page count', async ({ page }) => {
  await open(page, 'crop-pdf')
  await upload(page, [file('a.pdf', await pdf(2, 300))])
  await page.getByLabel('Unit').selectOption('pt')
  await page.getByLabel('top', { exact: true }).fill('20')
  await page.getByLabel('bottom', { exact: true }).fill('30')
  await page.getByLabel('left', { exact: true }).fill('10')
  await page.getByLabel('right', { exact: true }).fill('40')
  await page.getByRole('button', { name: 'Crop PDF' }).click()
  const out = await PDFDocument.load(await download(page))
  expect(out.getPageCount()).toBe(2)
  expect(out.getPage(0).getCropBox()).toMatchObject({ x: 10, y: 30, width: 250, height: 150 })
  expect(out.getPage(1).getCropBox()).toMatchObject({ x: 10, y: 30, width: 260, height: 150 })
  expect(out.getPage(0).getMediaBox()).toMatchObject({ width: 300, height: 200 })
})
