import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { heightOf, makeLabelled, rotateOf, widthOf } from '../src/lib/pdf/organize.fixtures'

const pdfFile = (name: string, bytes: Uint8Array) => ({
  name,
  mimeType: 'application/pdf',
  buffer: Buffer.from(bytes),
})

async function open(page: Page) {
  await page.goto('/tools/organize-pdf')
  await expect(page.locator('input[type=file]')).toBeAttached()
}
const upload = (page: Page, files: ReturnType<typeof pdfFile>[]) =>
  page.locator('input[type=file]').setInputFiles(files)

/** Current page order as short names: "a2" is page 2 of a.pdf, "blank" a blank page. */
async function order(page: Page): Promise<string[]> {
  const labels = await page
    .locator('[data-tile]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''))
  return labels.map((l) => {
    if (/blank page/.test(l)) return 'blank'
    const m = /([\w]+)\.pdf, page (\d+)/.exec(l) ?? /from page (\d+)/.exec(l)
    return m && m.length === 3 ? `${m[1]}${m[2]}` : `p${m?.[1]}`
  })
}
const tile = (page: Page, n: number) => page.locator('[data-tile]').nth(n - 1)

async function twoFiles(page: Page) {
  await open(page)
  await upload(page, [
    pdfFile('a.pdf', await makeLabelled(0, 4)),
    pdfFile('b.pdf', await makeLabelled(1, 3)),
  ])
  await expect(page.getByTestId('organize-summary')).toContainText('7 pages from 2 files')
}

async function download(page: Page): Promise<PDFDocument> {
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download organized PDF' }).click(),
  ])
  return PDFDocument.load(await readFile(await dl.path()))
}

test('two PDFs form one grid with file badges and a live summary', async ({ page }) => {
  await twoFiles(page)
  expect(await order(page)).toEqual(['a1', 'a2', 'a3', 'a4', 'b1', 'b2', 'b3'])
  await expect(page.getByText('File 2', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('list', { name: 'Files' }).getByRole('listitem')).toHaveCount(2)
  // thumbnails are drawn by pdf.js: the first pages get an image
  await expect(page.locator('[data-page-id] img').first()).toBeVisible({ timeout: 15000 })
})

test('keyboard only: focus moves with arrows, pages move with Ctrl+Shift+arrows, buttons do the same', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'keyboard shortcuts need a keyboard')
  await twoFiles(page)
  await tile(page, 1).focus()
  await page.keyboard.press('ArrowRight')
  await expect(tile(page, 2)).toBeFocused()
  await page.keyboard.press('Control+Shift+ArrowRight')
  expect(await order(page)).toEqual(['a1', 'a3', 'a2', 'a4', 'b1', 'b2', 'b3'])
  await expect(tile(page, 3)).toBeFocused() // focus follows the moved page
  await expect(page.getByTestId('organize-live')).toContainText(
    'Moved page later, now at position 3 of 7',
  )
  await page.keyboard.press('Control+Shift+Home')
  expect(await order(page)).toEqual(['a2', 'a1', 'a3', 'a4', 'b1', 'b2', 'b3'])
  await page.keyboard.press('End')
  await expect(tile(page, 7)).toBeFocused()
  await page.keyboard.press('Space') // select b3
  await page.getByRole('button', { name: 'Move to start' }).click()
  expect(await order(page)).toEqual(['b3', 'a2', 'a1', 'a3', 'a4', 'b1', 'b2'])
  await page.getByRole('button', { name: 'Move later' }).click()
  expect((await order(page)).slice(0, 3)).toEqual(['a2', 'b3', 'a1'])
  await page.getByRole('button', { name: 'Move to end' }).click()
  expect((await order(page)).at(-1)).toBe('b3')
  await page.getByRole('button', { name: 'Move earlier' }).click()
  expect((await order(page)).slice(-2)).toEqual(['b3', 'b2'])
})

test('selection: click, shift-click range, all, none, odd, even', async ({ page }) => {
  await twoFiles(page)
  await tile(page, 2).click()
  await tile(page, 4).click({ modifiers: ['Shift'] })
  await expect(page.getByTestId('organize-summary')).toContainText('3 selected')
  await page.getByRole('button', { name: 'Select all' }).click()
  await expect(page.getByTestId('organize-summary')).toContainText('7 selected')
  await page.getByRole('button', { name: 'Select none' }).click()
  await expect(page.getByTestId('organize-summary')).not.toContainText('selected')
  await page.getByRole('button', { name: 'Odd pages' }).click()
  await expect(page.getByTestId('organize-summary')).toContainText('4 selected')
  await page.getByRole('button', { name: 'Even pages' }).click()
  await expect(page.getByTestId('organize-summary')).toContainText('3 selected')
  await expect(tile(page, 2)).toHaveAttribute('aria-checked', 'true')
  await expect(tile(page, 1)).toHaveAttribute('aria-checked', 'false')
})

test('drag a page with the mouse; Escape cancels a drag', async ({ page, isMobile }) => {
  test.skip(isMobile, 'mouse drag')
  await page.setViewportSize({ width: 1280, height: 1100 }) // the sticky save bar must not cover the cards
  await twoFiles(page)
  const grip = page.getByRole('button', { name: 'Drag page 4 to a new place' })
  const gb = (await grip.boundingBox())!
  const target = (await page.locator('[data-page-id]').nth(0).boundingBox())!
  await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2)
  await page.mouse.down()
  await page.mouse.move(gb.x - 20, gb.y + 10, { steps: 4 })
  await page.mouse.move(target.x + 8, target.y + target.height / 2, { steps: 12 })
  await page.mouse.up()
  expect(await order(page)).toEqual(['a4', 'a1', 'a2', 'a3', 'b1', 'b2', 'b3'])
  // cancel
  const g2 = (await page.getByRole('button', { name: 'Drag page 1 to a new place' }).boundingBox())!
  const t2 = (await page.locator('[data-page-id]').nth(5).boundingBox())!
  await page.mouse.move(g2.x + g2.width / 2, g2.y + g2.height / 2)
  await page.mouse.down()
  await page.mouse.move(t2.x + t2.width / 2, t2.y + t2.height / 2, { steps: 12 })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect(await order(page)).toEqual(['a4', 'a1', 'a2', 'a3', 'b1', 'b2', 'b3'])
})

test('drag with the mouse on the page itself moves the whole selection', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'mouse drag')
  await page.setViewportSize({ width: 1280, height: 1100 })
  await twoFiles(page)
  await tile(page, 1).click()
  await tile(page, 2).click()
  const from = (await tile(page, 1).boundingBox())!
  const to = (await page.locator('[data-page-id]').nth(5).boundingBox())! // b2
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width * 0.8, to.y + to.height / 2, { steps: 15 })
  await page.mouse.up()
  expect(await order(page)).toEqual(['a3', 'a4', 'b1', 'b2', 'a1', 'a2', 'b3'])
})

test('rotate (per page and selection) changes the picture instantly and the saved /Rotate', async ({
  page,
}) => {
  await twoFiles(page)
  await page.getByRole('button', { name: 'Rotate page 1 right' }).click()
  await expect(page.locator('[data-page-id]').nth(0).locator('[data-rotation]')).toHaveAttribute(
    'data-rotation',
    '90',
  )
  await tile(page, 2).click()
  await tile(page, 3).click()
  await page.getByRole('button', { name: 'Rotate left' }).click()
  await expect(page.locator('[data-page-id]').nth(1).locator('[data-rotation]')).toHaveAttribute(
    'data-rotation',
    '270',
  )
  const out = await download(page)
  const angles = out.getPages().map((p) => p.getRotation().angle)
  expect(angles[0]).toBe((rotateOf(0, 0) + 90) % 360)
  expect(angles[1]).toBe((rotateOf(0, 1) + 270) % 360)
  expect(angles[2]).toBe((rotateOf(0, 2) + 270) % 360)
  expect(angles[3]).toBe(rotateOf(0, 3))
})

test('delete shows an Undo, Ctrl+Z and Redo work, the PDF has the remaining pages', async ({
  page,
  isMobile,
}) => {
  await twoFiles(page)
  await tile(page, 2).click()
  await tile(page, 5).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  expect(await order(page)).toEqual(['a1', 'a3', 'a4', 'b2', 'b3'])
  await expect(page.getByTestId('organize-notice')).toContainText('Deleted 2 pages')
  await page.getByTestId('organize-notice').getByRole('button', { name: 'Undo' }).click()
  expect(await order(page)).toEqual(['a1', 'a2', 'a3', 'a4', 'b1', 'b2', 'b3'])
  await page.getByRole('button', { name: 'Redo' }).click()
  expect(await order(page)).toEqual(['a1', 'a3', 'a4', 'b2', 'b3'])
  if (!isMobile) {
    await page.keyboard.press('Control+z')
    expect(await order(page)).toHaveLength(7)
    await page.keyboard.press('Control+Shift+z')
    expect(await order(page)).toHaveLength(5)
  }
  const out = await download(page)
  expect(out.getPageCount()).toBe(5)
  expect(out.getPages().map((p) => Math.round(p.getWidth()))).toEqual(
    [widthOf(0, 0), widthOf(0, 2), widthOf(0, 3), widthOf(1, 1), widthOf(1, 2)].map((w, i) =>
      rotateOf(i < 3 ? 0 : 1, [0, 2, 3, 1, 2][i]!) % 180 === 0 ? w : w,
    ),
  )
})

test('duplicate and blank page; the blank page has the neighbour size; download decodes', async ({
  page,
}) => {
  await twoFiles(page)
  await tile(page, 2).click()
  await page.getByRole('button', { name: 'Duplicate' }).click()
  expect(await order(page)).toEqual(['a1', 'a2', 'a2', 'a3', 'a4', 'b1', 'b2', 'b3'])
  await page.getByRole('button', { name: 'Select none' }).click()
  await tile(page, 1).click()
  await page.getByRole('button', { name: 'Insert blank page' }).click()
  expect((await order(page)).slice(0, 3)).toEqual(['a1', 'blank', 'a2'])
  await expect(page.getByTestId('organize-summary')).toContainText('9 pages from 2 files (1 blank)')
  const out = await download(page)
  expect(out.getPageCount()).toBe(9)
  const blank = out.getPage(1)
  const first = out.getPage(0)
  const shown = (p: typeof first) =>
    p.getRotation().angle % 180 === 90
      ? { w: p.getCropBox().height, h: p.getCropBox().width }
      : { w: p.getCropBox().width, h: p.getCropBox().height }
  expect(blank.getMediaBox().width).toBeCloseTo(shown(first).w, 1)
  expect(blank.getMediaBox().height).toBeCloseTo(shown(first).h, 1)
  expect(first.getMediaBox().width).toBe(widthOf(0, 0))
  expect(first.getMediaBox().height).toBe(heightOf(0, 0))
  await expect(page.getByRole('region', { name: 'Result' })).toContainText(
    'Saved organized.pdf: 9 pages',
  )
})

test('Enter opens a large preview, Escape closes it and focus returns to the page', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'keyboard')
  await twoFiles(page)
  await tile(page, 2).focus()
  await page.keyboard.press('Enter')
  const dlg = page.getByRole('dialog')
  await expect(dlg).toBeVisible()
  await expect(dlg.getByRole('heading', { name: 'Page 2 of 7' })).toBeVisible()
  await expect(dlg.locator('img')).toBeVisible({ timeout: 15000 })
  await page.keyboard.press('ArrowRight')
  await expect(dlg.getByRole('heading', { name: 'Page 3 of 7' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dlg).toBeHidden()
  await expect(tile(page, 3)).toBeFocused()
})

test('preview button works with a pointer', async ({ page }) => {
  await twoFiles(page)
  await tile(page, 1).click()
  await page.getByRole('button', { name: 'Preview' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
})

test('an encrypted PDF is refused with a pointer to Unlock PDF; a non-PDF is refused', async ({
  page,
}) => {
  await open(page)
  const d = await PDFDocument.create()
  d.addPage([100, 100])
  d.encrypt({ userPassword: 'x', ownerPassword: 'y' })
  await upload(page, [pdfFile('locked.pdf', await d.save())])
  await expect(page.getByRole('alert')).toContainText('Unlock PDF')
  await expect(page.locator('[data-tile]')).toHaveCount(0)
  await upload(page, [pdfFile('broken.pdf', new TextEncoder().encode('not a pdf'))])
  await expect(page.getByRole('alert')).toContainText('broken.pdf')
})

test('over the 500-page limit the file is refused with a clear message', async ({ page }) => {
  await open(page)
  const d = await PDFDocument.create()
  for (let i = 0; i < 501; i++) d.addPage([50, 50])
  await upload(page, [pdfFile('big.pdf', await d.save())])
  await expect(page.getByRole('alert')).toContainText('500-page limit')
  await expect(page.locator('[data-tile]')).toHaveCount(0)
})

test('start over clears everything after a confirmation', async ({ page }) => {
  await twoFiles(page)
  await page.getByRole('button', { name: 'Start over' }).click()
  await page.getByRole('button', { name: 'Keep working' }).click()
  await expect(page.locator('[data-tile]')).toHaveCount(7)
  await page.getByRole('button', { name: 'Start over' }).click()
  await page.getByRole('button', { name: 'Yes, start over' }).click()
  await expect(page.locator('[data-tile]')).toHaveCount(0)
  await expect(page.locator('input[type=file]')).toBeAttached()
})

test('360 px: no horizontal scroll, two columns, per-page buttons visible and at least 44 px tall', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await twoFiles(page)
  const m = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }))
  expect(m.sw).toBeLessThanOrEqual(m.cw)
  const lis = await page
    .locator('[data-page-id]')
    .evaluateAll((els) => els.slice(0, 4).map((e) => Math.round(e.getBoundingClientRect().left)))
  expect(new Set(lis).size).toBe(2)
  const rot = page.getByRole('button', { name: 'Rotate page 1 right' })
  await expect(rot).toBeVisible()
  const b = (await rot.boundingBox())!
  expect(b.height).toBeGreaterThanOrEqual(44)
  expect(b.width).toBeGreaterThanOrEqual(40)
})

test('1280 px shows six or more columns', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop width')
  await page.setViewportSize({ width: 1280, height: 900 })
  await twoFiles(page)
  const tops = await page
    .locator('[data-page-id]')
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)))
  expect(tops.filter((t) => t === tops[0]).length).toBeGreaterThanOrEqual(6)
})

test('no console errors and nothing sent anywhere: all requests are same-origin GETs for app files', async ({
  page,
}) => {
  const errors: string[] = []
  const requests: { url: string; method: string; body: string | null }[] = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('request', (r) => requests.push({ url: r.url(), method: r.method(), body: r.postData() }))
  await twoFiles(page)
  await expect(page.locator('[data-page-id] img').first()).toBeVisible({ timeout: 15000 })
  await tile(page, 1).click()
  await page.getByRole('button', { name: 'Rotate right' }).click()
  await download(page)
  expect(errors).toEqual([])
  const origin = new URL(page.url()).origin
  for (const r of requests) {
    if (r.url.startsWith('blob:') || r.url.startsWith('data:')) continue
    expect(r.url.startsWith(origin), r.url).toBe(true)
    expect(r.method, r.url).toBe('GET')
    expect(r.body, r.url).toBeNull()
    expect(r.url).not.toMatch(/\/api\/v1\/tools\//)
  }
})

test('dark mode: the grid renders and selected cards are distinguishable', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('opentools.theme', 'dark'))
  await twoFiles(page)
  await expect(page.locator('html')).toHaveClass(/dark/)
  await tile(page, 1).click()
  await expect(tile(page, 1)).toHaveAttribute('aria-checked', 'true')
})

test('a 120-page file keeps the DOM small: only pages near the viewport are drawn', async ({
  page,
}) => {
  test.setTimeout(120000)
  await open(page)
  const d = await PDFDocument.create()
  for (let i = 0; i < 120; i++) d.addPage([300 + (i % 5) * 20, 400])
  await upload(page, [pdfFile('long.pdf', await d.save())])
  await expect(page.getByTestId('organize-summary')).toContainText('120 pages')
  await expect(page.locator('[data-page-id] img').first()).toBeVisible({ timeout: 20000 })
  const first = await page.locator('[data-page-id] img').count()
  const buttons = await page.locator('[data-page-id] button').count()
  expect(first).toBeLessThan(80)
  expect(buttons).toBeLessThan(120 * 4) // far pages have no buttons
  await page.mouse.wheel(0, 60000)
  await expect(page.locator('[data-page-id] img').last()).toBeVisible({ timeout: 20000 })
  expect(await page.locator('[data-page-id] img').count()).toBeLessThan(80)
})
