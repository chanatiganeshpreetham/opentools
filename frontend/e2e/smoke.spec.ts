import { expect, test } from '@playwright/test'

test('home lists tools from the backend and tool page opens', async ({ page }) => {
  await page.goto('/')
  const link = page.getByRole('link', { name: 'JSON Formatter & Validator' })
  await expect(link).toBeVisible()
  await link.click()
  await expect(page.getByLabel('JSON', { exact: true })).toBeVisible()
})

test('health endpoint reachable through the frontend origin', async ({ request }) => {
  const res = await request.get('/api/v1/health')
  expect(res.ok()).toBeTruthy()
  expect(await res.json()).toEqual({ status: 'ok' })
})
