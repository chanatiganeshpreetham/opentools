import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, test } from '@playwright/test'

async function pdf(pages: number): Promise<Buffer> {
  const d = await PDFDocument.create()
  for (let i = 0; i < pages; i++) d.addPage([100 + i * 10, 200])
  return Buffer.from(await d.save())
}

test('Home leads with common jobs; a tile opens the right tool and More tools reaches the catalogue', async ({
  page,
}) => {
  await page.goto('/')
  const strip = page.getByRole('region', { name: 'Common jobs' })
  await expect(strip).toBeVisible()
  await expect(strip.getByRole('link', { name: /^Merge PDF/ })).toBeVisible()
  await expect(strip.getByRole('link', { name: /^PDF to JPG/ })).toBeVisible()
  await strip.getByRole('link', { name: 'More tools' }).click()
  await expect(page.getByRole('group', { name: 'Filter by category' })).toBeInViewport()
  await strip.getByRole('link', { name: /^Compress PDF/ }).click()
  await expect(page).toHaveURL(/\/tools\/optimize-pdf$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Compress PDF' })).toBeVisible()
})

test('search finds tools by what people type', async ({ page }) => {
  await page.goto('/?q=shrink pdf')
  await expect(page.getByRole('link', { name: 'Compress PDF' })).toBeVisible()
  await page.goto('/?q=jpg')
  await expect(page.getByRole('link', { name: 'PDF to JPG / PNG' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'JPG / PNG to PDF' })).toBeVisible()
})

test('categories show the top tools and Show all expands', async ({ page }) => {
  await page.goto('/')
  const dev = page.getByRole('region', { name: /^Developer/ })
  await expect(dev.getByRole('heading', { level: 3 })).toHaveCount(8)
  await dev.getByRole('button', { name: /^Show all/ }).click()
  expect(await dev.getByRole('heading', { level: 3 }).count()).toBeGreaterThan(8)
})

test('header category links work (menu on small screens) and Help page is reachable', async ({
  page,
}) => {
  await page.goto('/')
  const menu = page.getByRole('button', { name: 'Menu' })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'PDF' }).click()
  await expect(page).toHaveURL(/\?cat=pdf/)
  await expect(page.getByRole('button', { name: 'PDF', exact: false }).first()).toBeVisible()
  if (await menu.isVisible()) await menu.click()
  await page
    .getByRole('navigation', { name: 'Primary' })
    .getByRole('link', { name: 'Help' })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: 'Help and FAQ' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Is my file uploaded?' })).toBeVisible()
})

test('Report a problem footer link lands on that section', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('contentinfo').getByRole('link', { name: 'Report a problem' }).click()
  await expect(page.getByRole('heading', { name: 'How do I report a problem?' })).toBeInViewport()
})

test('file picker is a primary button with accepted-type wording; after a result there is a Next step', async ({
  page,
}) => {
  await page.goto('/tools/merge-pdf')
  await expect(page.getByText('Select PDF files')).toBeVisible()
  await page.locator('input[type=file]').setInputFiles([
    { name: 'a.pdf', mimeType: 'application/pdf', buffer: await pdf(1) },
    { name: 'b.pdf', mimeType: 'application/pdf', buffer: await pdf(2) },
  ])
  await page.getByRole('button', { name: /^Merge 2 PDFs/ }).click()
  await expect(page.getByText(/2 files merged into 3 pages/)).toBeVisible()
  await expect(page.getByText(/The new file has 3 pages/)).toBeVisible()
  const next = page.getByRole('navigation', { name: 'Next step' })
  await expect(next.getByRole('link')).toHaveCount(3)
  await next.getByRole('link', { name: 'Reorder PDF pages' }).click()
  await expect(page).toHaveURL(/\/tools\/reorder-pdf$/)
})

test('server tool shows one short banner with Details, before any upload', async ({ page }) => {
  await page.goto('/tools/protect-pdf')
  await expect(page.getByRole('heading', { name: /PDF and password are uploaded/ })).toBeVisible()
  const details = page.getByText('Details', { exact: true })
  await expect(details).toHaveCount(1)
  await details.click()
  await expect(
    page.locator('details').getByText(/safety sweep removes anything left/),
  ).toBeVisible()
})

test('not-found pages carry a noindex tag', async ({ page }) => {
  await page.goto('/nowhere')
  await expect(page.locator('meta[name="robots"][content="noindex"]')).toHaveCount(1)
})

test('no horizontal scroll on Home and Help at 360px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  for (const p of ['/', '/help']) {
    await page.goto(p)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  }
})
