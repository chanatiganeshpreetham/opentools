// Reviewer (Phase 6) regression tests. Each test documents a confirmed defect from docs/TEST_REPORT_PHASE6.md.
// They FAIL on the current build and should pass once the defect is fixed.
import { expect, test } from '@playwright/test'

test('REVIEW-D1 (S1): CSV to JSON keeps rows whose only field is an explicit empty string ""', async ({
  page,
}) => {
  await page.goto('/tools/csv-to-json')
  await page.getByLabel('CSV', { exact: true }).fill('a\n""\nx\n""')
  // RFC 4180 / Python csv: header + 3 records (empty, x, empty).
  await expect(page.getByText('Converted 3 rows.')).toBeVisible()
  const out = await page.getByLabel('JSON', { exact: true }).inputValue()
  expect(JSON.parse(out)).toEqual([{ a: '' }, { a: 'x' }, { a: '' }])
})
