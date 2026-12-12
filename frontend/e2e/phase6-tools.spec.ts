import { expect, test } from '@playwright/test'

test('unit converter gives exact results and handles temperature', async ({ page }) => {
  await page.goto('/tools/unit-converter')
  await page.getByLabel('Value', { exact: true }).fill('1')
  await expect(page.getByTestId('unit-result')).toHaveText('25.4')
  await page.getByLabel('Quantity').selectOption('temperature')
  await page.getByLabel('Value', { exact: true }).fill('100')
  await page.getByLabel('From', { exact: true }).selectOption('C')
  await page.getByLabel('To', { exact: true }).selectOption('F')
  await expect(page.getByTestId('unit-result')).toHaveText('212')
  await page.getByLabel('Value', { exact: true }).fill('-300')
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText('absolute zero')
})

test('percentage and date calculators', async ({ page }) => {
  await page.goto('/tools/percentage-calculator')
  await expect(page.getByTestId('pct-result')).toHaveText('30')
  await page.goto('/tools/date-calculator')
  await page.getByLabel('Start date (YYYY-MM-DD)').fill('2024-01-31')
  await page.getByLabel('End date (YYYY-MM-DD)').fill('2024-03-01')
  await expect(page.getByTestId('date-result')).toContainText('1 month, 1 day')
  await page.getByLabel('End date (YYYY-MM-DD)').fill('2024-02-30')
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText(
    'not a real calendar date',
  )
})

test('markdown preview renders safely and never runs scripts or loads remote images', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  let dialog = false
  page.on('dialog', async (d) => {
    dialog = true
    await d.dismiss()
  })
  await page.goto('/tools/markdown-preview')
  await page
    .getByLabel('Markdown', { exact: true })
    .fill(
      '# Hi\n\n<img src=x onerror=alert(1)>\n\n<script>alert(2)</script>\n\n![t](https://tracker.example/p.gif)\n\n[bad](javascript:alert(3))',
    )
  const preview = page.getByTestId('md-preview')
  await expect(preview.locator('h3')).toHaveText('Hi')
  await expect(preview.locator('script, [onerror]')).toHaveCount(0)
  await expect(preview.locator('a[href^="javascript"]')).toHaveCount(0)
  await expect(page.getByText('not loaded')).toBeVisible()
  await page.waitForTimeout(500)
  expect(dialog).toBe(false)
  expect(requests.filter((u) => u.includes('tracker.example'))).toEqual([])
})
