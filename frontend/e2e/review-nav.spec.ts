// Reviewer: offline, back/forward, reload and repeat-run behaviour.
import { expect, test } from '@playwright/test'

test('review: back/forward and reload keep tool state sane; repeated runs are stable', async ({
  page,
}) => {
  await page.goto('/')
  await page
    .getByRole('link', { name: /Merge PDF/ })
    .first()
    .click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Merge PDF')
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Merge PDF')
  await page.goForward()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Merge PDF')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Merge PDF')
  await page.goto('/tools/json-formatter')
  for (let i = 0; i < 5; i++) {
    await page.getByLabel('JSON', { exact: true }).fill(`{"i":${i}}`)
    await expect(page.getByLabel('Result')).toHaveValue(new RegExp(`"i": ${i}`))
  }
})

test('review: once loaded, a browser tool keeps working offline; opening a not-yet-loaded tool offline fails gracefully', async ({
  page,
  context,
}) => {
  await page.goto('/tools/base64')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Base64 encode & decode')
  await context.setOffline(true)
  await page.getByLabel('Text', { exact: true }).first().fill('hello offline')
  await expect(page.getByText('aGVsbG8gb2ZmbGluZQ==').first()).toBeVisible()
  // client-side navigation to a lazily loaded tool while offline
  await page
    .getByRole('link', { name: /OpenTools/ })
    .first()
    .click()
  await page
    .getByRole('link', { name: /Hash generator/ })
    .first()
    .click()
  const h1 = page.getByRole('heading', { level: 1 })
  await expect(h1.or(page.getByRole('alert')).first()).toBeVisible({ timeout: 10_000 })
  const text = await page.locator('body').innerText()
  expect(text).not.toMatch(/Unexpected Application Error|undefined|TypeError/)
})
