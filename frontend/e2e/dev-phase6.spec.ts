import { expect, test } from '@playwright/test'

test('JSON path query returns matches and normalised paths', async ({ page }) => {
  await page.goto('/tools/json-path-query')
  await page.getByLabel('Path', { exact: true }).fill('$.store.book[*].title')
  await expect(page.getByText('2 matches.')).toBeVisible()
  await expect(page.getByLabel('Matching values (JSON array)')).toHaveValue(/"A"[\s\S]*"B"/)
  await expect(page.getByLabel('Where each value was found')).toHaveValue(
    "$['store']['book'][0]['title']\n$['store']['book'][1]['title']",
  )
  await page.getByLabel('Path', { exact: true }).fill('$.store.book[?(@.price<10)]')
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText('not supported')
})

test('JSON diff creates a patch that can be applied back', async ({ page }) => {
  await page.goto('/tools/json-diff-patch')
  await expect(page.getByText(/\d+ operations?\./)).toBeVisible()
  const patch = await page.getByLabel('JSON Patch', { exact: true }).inputValue()
  const ops = JSON.parse(patch) as { op: string; path: string }[]
  expect(ops.map((o) => `${o.op} ${o.path}`).sort()).toEqual([
    'add /city',
    'remove /age',
    'replace /tags/1',
  ])
  await page.getByLabel('What to do').selectOption('apply')
  await page.getByLabel('Patch (RFC 6902, an array of operations)').fill(patch)
  const out = JSON.parse(await page.getByLabel('Result', { exact: true }).inputValue())
  expect(out).toEqual({ name: 'Ann', tags: ['x', 'y'].slice(0, 1).concat('z'), city: 'Oslo' })
})

test('CSV statistics shows exact numbers', async ({ page }) => {
  await page.goto('/tools/csv-statistics')
  await page.getByLabel('CSV', { exact: true }).fill('name,score\nAnn,0.1\nBob,0.2\nCy,\n')
  await expect(page.getByTestId('stat-score-Sum')).toHaveText('0.3')
  await expect(page.getByTestId('stat-score-Empty')).toHaveText('1')
  await expect(page.getByTestId('stat-name-Type')).toHaveText('text')
})

for (const id of [
  'json-diff-patch',
  'json-path-query',
  'csv-statistics',
  'markdown-preview',
  'unit-converter',
  'date-calculator',
]) {
  test(`${id} has no horizontal overflow at 360px`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await page.goto(`/tools/${id}`)
    await expect(page.locator('h1')).toHaveCount(1)
    const [sw, cw] = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.clientWidth,
    ])
    expect(sw).toBeLessThanOrEqual(cw)
  })
}
