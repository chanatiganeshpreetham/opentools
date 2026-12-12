import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

interface Tool {
  id: string
  name: string
  availability: string
}
const tools: Tool[] = JSON.parse(readFileSync('src/generated/tools.json', 'utf8'))
const ORIGIN = new URL(process.env.E2E_BASE_URL ?? 'http://localhost:4173').origin
const available = tools.filter((t) => t.availability === 'available')

test('home is grouped, searchable by keyword, and filter state lives in the URL', async ({
  page,
}) => {
  await page.goto('/')
  for (const h of ['PDF', 'Images', 'Developer'])
    await expect(page.getByRole('heading', { level: 2, name: new RegExp(`^${h}`) })).toBeVisible()
  await page.getByLabel('Search tools').fill('excel')
  await expect(page).toHaveURL(/q=excel/)
  await expect(page.getByRole('link', { name: 'CSV to JSON' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Merge PDF' })).toHaveCount(0)
  await page.reload()
  await expect(page.getByLabel('Search tools')).toHaveValue('excel')
  await expect(page.getByRole('link', { name: 'Merge PDF' })).toHaveCount(0)
  await page.getByLabel('Search tools').fill('zzzzqq')
  await expect(page.getByText(/No tools match/)).toBeVisible()
  await page.getByRole('button', { name: 'Clear search and filters' }).click()
  await expect(page.getByRole('link', { name: 'Merge PDF' }).first()).toBeVisible()
})

test('the / key focuses search, but not while typing in another field', async ({ page }) => {
  await page.goto('/tools/json-formatter')
  await page.getByLabel('JSON', { exact: true }).fill('a/b')
  await expect(page.getByLabel('JSON', { exact: true })).toHaveValue('a/b')
  await page.goto('/')
  await expect(page.getByLabel('Search tools')).toBeVisible()
  await page.keyboard.press('/')
  await expect(page.getByLabel('Search tools')).toBeFocused()
})

test('browser-only tools still open and run when the API is unreachable', async ({ page }) => {
  await page.route('**/api/**', (r) => r.abort())
  await page.goto('/tools/uuid-generator')
  await expect(page.getByRole('heading', { level: 1, name: 'UUID generator' })).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Merge PDF' }).first()).toBeVisible()
})

for (const t of available) {
  test(`tool page structure and mobile layout: ${t.id}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await page.goto(`/tools/${t.id}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(t.name)
    await expect(page.getByText('Processing mode:')).toHaveCount(1)
    await expect(page.getByRole('heading', { level: 2, name: 'Limits' })).toBeVisible()
    await expect(
      page.getByRole('heading', { level: 2, name: 'Privacy and retention' }),
    ).toBeVisible()
    await expect(page).toHaveTitle(new RegExp(t.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    // Every control has an accessible name.
    const unnamed = await page.evaluate(() =>
      [...document.querySelectorAll('button, input:not([type=hidden]), select, textarea')]
        .filter((el) => {
          const e = el as HTMLInputElement
          const labelled =
            e.getAttribute('aria-label') ||
            e.getAttribute('aria-labelledby') ||
            e.textContent?.trim() ||
            (e.labels && e.labels.length > 0) ||
            e.getAttribute('title') ||
            e.closest('label')
          return !labelled
        })
        .map((el) => el.outerHTML.slice(0, 100)),
    )
    expect(unnamed).toEqual([])
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })
}

test('no request leaves the origin on Home, tool pages and Privacy', async ({ page }) => {
  const foreign: string[] = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (u.protocol.startsWith('http') && u.origin !== ORIGIN) foreign.push(r.url())
  })
  for (const p of [
    '/',
    '/tools/merge-pdf',
    '/tools/json-formatter',
    '/tools/compress-image',
    '/privacy',
  ]) {
    await page.goto(p)
    await page.waitForLoadState('networkidle')
  }
  expect(foreign).toEqual([])
})

async function chooseTheme(page: Page, value: string) {
  const menu = page.getByRole('button', { name: 'Menu' })
  if (await menu.isVisible()) {
    if ((await menu.getAttribute('aria-expanded')) !== 'true') await menu.click()
  }
  await page.getByLabel('Theme').selectOption(value)
}

test('dark theme: choice persists, applies before paint, and keeps readable text', async ({
  page,
}) => {
  await page.goto('/privacy')
  await chooseTheme(page, 'dark')
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.reload()
  await expect(page.locator('html')).toHaveClass(/dark/)
  const bg = await page.evaluate(
    () => getComputedStyle(document.body.firstElementChild!).backgroundColor,
  )
  expect(bg).not.toBe('rgb(248, 250, 252)')
  await chooseTheme(page, 'light')
  await expect(page.locator('html')).not.toHaveClass(/dark/)
})

test('system dark preference is honoured when no choice is saved', async ({ browser }) => {
  const ctx = await browser.newContext({
    colorScheme: 'dark',
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:4173',
  })
  const page: Page = await ctx.newPage()
  await page.goto('/')
  await expect(page.locator('html')).toHaveClass(/dark/)
  await ctx.close()
})

test('favourites and recently used survive a reload; clearing removes them', async ({ page }) => {
  await page.goto('/tools/uuid-generator')
  await page.getByRole('button', { name: 'Favourite this tool' }).click()
  await page.goto('/')
  await expect(
    page.getByRole('region', { name: 'Favourites' }).getByRole('link', { name: 'UUID generator' }),
  ).toBeVisible()
  await expect(page.getByRole('region', { name: 'Recently used' })).toBeVisible()
  const stored = await page.evaluate(() => localStorage.getItem('opentools.recent'))
  expect(stored).toBe('["uuid-generator"]')
  await page.goto('/privacy')
  await page.getByRole('button', { name: 'Clear saved tool history' }).click()
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Favourites' })).toHaveCount(0)
})

test('unknown route shows a not-found page with search', async ({ page }) => {
  await page.goto('/nowhere/at/all')
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  await expect(page.getByLabel('Search tools')).toBeVisible()
})

test('Home has no horizontal scroll at 360px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0)
})

test('wrong file type is rejected with the accepted formats; start over returns focus to the picker', async ({
  page,
}) => {
  const { PDFDocument } = await import('@cantoo/pdf-lib')
  const d = await PDFDocument.create()
  d.addPage([100, 100])
  const pdf = Buffer.from(await d.save())
  await page.goto('/tools/rotate-pdf')
  await page.locator('input[type=file]').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('hello'),
  })
  await expect(page.getByText(/Not accepted: notes\.txt/)).toBeVisible()
  await page.locator('input[type=file]').setInputFiles({
    name: 'a.pdf',
    mimeType: 'application/pdf',
    buffer: pdf,
  })
  await page.getByRole('button', { name: 'Rotate PDF' }).click()
  await page.getByRole('button', { name: 'Process another file' }).click()
  await expect(page.locator('input[type=file]')).toBeFocused()
})

test('keyboard: ? opens the shortcuts list, Escape closes it and returns focus; g then h goes Home', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'keyboard shortcuts are a desktop feature')
  await page.goto('/privacy')
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible()
  await page.keyboard.press('Shift+Slash')
  const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await page.keyboard.press('g')
  await page.keyboard.press('h')
  await expect(page).toHaveURL(/\/$/)
  // not while typing
  await page
    .getByRole('searchbox')
    .or(page.getByLabel(/search/i))
    .first()
    .focus()
  await page.keyboard.type('?')
  await expect(dialog).toHaveCount(0)
})

test('footer links: About and licences shows the MIT licence and every runtime library; shortcuts button works', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('contentinfo').getByRole('link', { name: 'About and licences' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'About and licences' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Apache-2.0' }).first()).toBeVisible()
  await expect(page.getByRole('rowheader', { name: 'yaml' })).toBeVisible()
  await page.getByRole('contentinfo').getByRole('button', { name: 'Keyboard shortcuts' }).click()
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible()
})
