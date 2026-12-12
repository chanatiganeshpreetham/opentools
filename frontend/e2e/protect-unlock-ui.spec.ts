import { expect, test, type Page } from '@playwright/test'

const PDF = {
  name: 'Q1 report.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.7\n'),
}
const SECRET = 'S3cretPassw0rd-xyz'

type Reply = { status: number; code?: string }

/** Mock the API; record every request URL so we can prove the password never appears in one. */
async function mock(page: Page, reply: Reply | (() => Reply)) {
  const urls: string[] = []
  await page.route('**/api/v1/tools/*-pdf*', async (route) => {
    const r = typeof reply === 'function' ? reply() : reply
    urls.push(route.request().url())
    if (r.status === 200)
      return route.fulfill({ status: 200, contentType: 'application/pdf', body: '%PDF-1.7 out' })
    await route.fulfill({
      status: r.status,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: r.code, message: 'm', request_id: 'r1' } }),
    })
  })
  return urls
}

async function noHorizontalScroll(page: Page) {
  const w = await page.evaluate(
    () => [document.documentElement.scrollWidth, innerWidth] as [number, number],
  )
  expect(w[0]).toBeLessThanOrEqual(w[1])
}

test.describe('Protect PDF UI', () => {
  test('discloses upload first, validates, protects, and never puts the password in a URL', async ({
    page,
  }) => {
    const urls = await mock(page, { status: 200 })
    await page.goto('/tools/protect-pdf')
    await expect(page.getByRole('heading', { name: /PDF and password are uploaded/ })).toBeVisible()
    await expect(page.getByTestId('mode-line')).toContainText('Uploads to our server')
    await noHorizontalScroll(page)

    const btn = page.getByRole('button', { name: 'Upload and protect' })
    await expect(btn).toBeDisabled()
    await page.locator('input[type=file]').setInputFiles(PDF)
    const pw = page.getByLabel('Password', { exact: true })
    await expect(pw).toHaveAttribute('type', 'password')
    await expect(pw).toHaveAttribute('autocomplete', 'new-password')
    await pw.fill(SECRET)
    await page.getByLabel('Confirm password', { exact: true }).fill(SECRET + 'x')
    await expect(page.getByText('The passwords do not match.')).toBeVisible()
    await expect(btn).toBeDisabled()
    await noHorizontalScroll(page)

    await page.getByLabel('Confirm password', { exact: true }).fill(SECRET)
    await page.getByRole('button', { name: 'Show password', exact: true }).click()
    await expect(pw).toHaveAttribute('type', 'text')
    await btn.click()
    await expect(
      page.getByRole('button', { name: /Download Q1 report-protected\.pdf/ }),
    ).toBeVisible()
    expect(urls.length).toBe(1)
    for (const u of urls) expect(decodeURIComponent(u)).not.toContain(SECRET)
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain(SECRET)

    await page.getByRole('button', { name: 'Process another file' }).click()
    await expect(page.getByLabel('Password', { exact: true })).toHaveValue('')
  })

  test('maps already_encrypted and rate_limited', async ({ page }) => {
    let r: Reply = { status: 422, code: 'already_encrypted' }
    await mock(page, () => r)
    await page.goto('/tools/protect-pdf')
    await page.locator('input[type=file]').setInputFiles(PDF)
    await page.getByLabel('Password', { exact: true }).fill('abc')
    await page.getByLabel('Confirm password', { exact: true }).fill('abc')
    await page.getByRole('button', { name: 'Upload and protect' }).click()
    await expect(page.getByRole('alert').getByText(/already has a password/)).toBeVisible()
    await expect(page.getByRole('link', { name: 'Go to Unlock PDF' })).toBeVisible()
    r = { status: 429, code: 'rate_limited' }
    await page.getByRole('button', { name: 'Upload and protect' }).click()
    await expect(
      page
        .getByRole('alert')
        .getByText(/try again later/i)
        .first(),
    ).toBeVisible()
    await noHorizontalScroll(page)
  })

  test('keyboard only: tab to the file picker and password fields', async ({ page }) => {
    await page.goto('/tools/protect-pdf')
    await page.locator('input[type=file]').focus()
    await page.keyboard.press('Tab')
    await expect(page.getByLabel('Password', { exact: true })).toBeFocused()
  })

  test('cancel stops a running request', async ({ page }) => {
    await page.route('**/api/v1/tools/protect-pdf*', () => new Promise(() => {}))
    await page.goto('/tools/protect-pdf')
    await page.locator('input[type=file]').setInputFiles(PDF)
    await page.getByLabel('Password', { exact: true }).fill('abc')
    await page.getByLabel('Confirm password', { exact: true }).fill('abc')
    await page.getByRole('button', { name: 'Upload and protect' }).click()
    await expect(
      page.getByRole('status').filter({ hasText: /Uploading and encrypting/ }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByText('Cancelled.')).toBeVisible()
  })
})

test.describe('Unlock PDF UI', () => {
  test('wrong password keeps the file, clears and focuses the field, retry succeeds', async ({
    page,
  }) => {
    let n = 0
    const urls = await mock(page, () =>
      n++ === 0 ? { status: 401, code: 'wrong_password' } : { status: 200 },
    )
    await page.goto('/tools/unlock-pdf')
    await expect(page.getByRole('heading', { name: /PDF and password are uploaded/ })).toBeVisible()
    await page.locator('input[type=file]').setInputFiles(PDF)
    const pw = page.getByLabel(/^Password \(leave blank/)
    await expect(pw).toHaveAttribute('autocomplete', 'current-password')
    await pw.fill(SECRET)
    await page.getByRole('button', { name: 'Upload and unlock' }).click()
    await expect(page.getByText(/did not open this PDF/)).toBeVisible()
    await expect(page.getByText('Q1 report.pdf')).toBeVisible()
    await expect(pw).toBeFocused()
    await expect(pw).toHaveValue('')
    await noHorizontalScroll(page)
    await pw.fill(SECRET)
    await page.getByRole('button', { name: 'Upload and unlock' }).click()
    await expect(
      page.getByRole('button', { name: /Download Q1 report-unlocked\.pdf/ }),
    ).toBeVisible()
    for (const u of urls) expect(decodeURIComponent(u)).not.toContain(SECRET)
  })

  test('not_encrypted points to the next step', async ({ page }) => {
    await mock(page, { status: 422, code: 'not_encrypted' })
    await page.goto('/tools/unlock-pdf')
    await page.locator('input[type=file]').setInputFiles(PDF)
    await page.getByRole('button', { name: 'Upload and unlock' }).click()
    await expect(page.getByText(/nothing to remove/)).toBeVisible()
    await expect(page.getByRole('link', { name: 'Go to Protect PDF' })).toBeVisible()
  })
})

test('360px layout has no horizontal scroll on both pages', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  for (const path of ['/tools/protect-pdf', '/tools/unlock-pdf']) {
    await page.goto(path)
    await page.locator('input[type=file]').setInputFiles(PDF)
    await noHorizontalScroll(page)
  }
})
