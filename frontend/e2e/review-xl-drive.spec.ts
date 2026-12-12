// Reviewer exploration driver for spreadsheets (env REVIEW_XL, REVIEW_XLOUT). Skipped unless set.
import { expect, test } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const IN = process.env.REVIEW_XL
const OUT = process.env.REVIEW_XLOUT
test.skip(!IN || !OUT)
test.describe.configure({ timeout: 90_000 })
for (const f of ['adv.xlsx', 'bomb.xlsx']) {
  test(`xlsx-to-csv ${f}`, async ({ page }) => {
    await page.goto('/tools/xlsx-to-csv')
    await page.locator('input[type=file]').setInputFiles(join(IN!, f))
    const btn = page.getByRole('button', { name: 'Convert to CSV' })
    const alert = page.getByRole('alert').filter({ hasText: /./ }).first()
    await expect(btn.or(alert)).toBeVisible({ timeout: 60_000 })
    if (await alert.isVisible())
      return void writeFileSync(join(OUT!, f + '.err.txt'), await alert.innerText())
    await page.getByLabel('Add a BOM so Excel reads UTF-8').uncheck()
    await btn.click()
    const dl = page.getByRole('button', { name: /^Download / }).first()
    await expect(dl.or(alert)).toBeVisible({ timeout: 60_000 })
    if (await alert.isVisible())
      return void writeFileSync(join(OUT!, f + '.err.txt'), await alert.innerText())
    const [d] = await Promise.all([page.waitForEvent('download'), dl.click()])
    writeFileSync(join(OUT!, f + '.csv'), readFileSync((await d.path()) as string))
  })
}
test('csv-to-xlsx bom.csv', async ({ page }) => {
  await page.goto('/tools/csv-to-xlsx')
  await page.locator('input[type=file]').setInputFiles(join(IN!, 'bom.csv'))
  await page.getByRole('button', { name: /^Convert/ }).click()
  const dl = page.getByRole('button', { name: /^Download / }).first()
  await expect(dl).toBeVisible({ timeout: 30_000 })
  const [d] = await Promise.all([page.waitForEvent('download'), dl.click()])
  writeFileSync(join(OUT!, 'bom.xlsx'), readFileSync((await d.path()) as string))
})
