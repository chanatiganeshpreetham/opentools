// Reviewer exploration driver: pushes adversarial PDFs (env REVIEW_FX) through the PDF tools and saves the
// outputs (env REVIEW_OUT) for independent verification with pypdf. Skipped unless both are set.
import { expect, test, type Page } from '@playwright/test'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const FX = process.env.REVIEW_FX
const OUT = process.env.REVIEW_OUT
test.skip(!FX || !OUT)

test.describe.configure({ timeout: 40_000 })
const fixtures = FX
  ? readdirSync(FX).filter(
      (f) =>
        f.endsWith('.pdf') &&
        (!process.env.REVIEW_ONLY || process.env.REVIEW_ONLY.split(',').includes(f)),
    )
  : []
const up = (page: Page, f: string) => page.locator('input[type=file]').setInputFiles(join(FX!, f))

async function outcome(page: Page, tag: string) {
  const dl = page.getByRole('button', { name: /^Download / })
  const alert = page.getByRole('alert').filter({ hasText: /./ })
  await expect(dl.or(alert).first()).toBeVisible({ timeout: 8_000 })
  if (await alert.count()) {
    writeFileSync(join(OUT!, `${tag}.err.txt`), (await alert.first().innerText()).trim())
    return
  }
  const [d] = await Promise.all([page.waitForEvent('download'), dl.first().click()])
  writeFileSync(join(OUT!, `${tag}.out`), readFileSync((await d.path()) as string))
}

for (const f of fixtures) {
  const n = f.replace('.pdf', '')
  test(`rotate ${f}`, async ({ page }) => {
    await page.goto('/tools/rotate-pdf')
    await up(page, f)
    await page.getByLabel('Rotate clockwise by').selectOption('90')
    await page
      .getByRole('button', { name: 'Rotate PDF' })
      .click({ timeout: 3_000 })
      .catch(() => {})
    await outcome(page, `rotate__${n}`)
  })
  test(`split ${f}`, async ({ page }) => {
    await page.goto('/tools/split-pdf')
    await up(page, f)
    await page.getByLabel('Pages', { exact: true }).fill('2,1')
    await page
      .getByRole('button', { name: 'Split PDF' })
      .click({ timeout: 3_000 })
      .catch(() => {})
    await outcome(page, `split__${n}`)
  })
  test(`delete ${f}`, async ({ page }) => {
    await page.goto('/tools/delete-pdf-pages')
    await up(page, f)
    await page.getByLabel('Pages to delete').fill('1')
    await page
      .getByRole('button', { name: 'Delete pages' })
      .click({ timeout: 3_000 })
      .catch(() => {})
    await outcome(page, `delete__${n}`)
  })
  test(`reorder ${f}`, async ({ page }) => {
    await page.goto('/tools/reorder-pdf')
    await up(page, f)
    await page
      .getByRole('button', { name: 'Fill in reverse order' })
      .click({ timeout: 3_000 })
      .catch(() => {})
    await page
      .getByRole('button', { name: 'Reorder pages' })
      .click({ timeout: 3_000 })
      .catch(() => {})
    await outcome(page, `reorder__${n}`)
  })
  test(`numbers ${f}`, async ({ page }) => {
    await page.goto('/tools/pdf-page-numbers')
    await up(page, f)
    await page
      .getByRole('button', { name: 'Add page numbers' })
      .click({ timeout: 3_000 })
      .catch(() => {})
    await outcome(page, `numbers__${n}`)
  })
  test(`optimize ${f}`, async ({ page }) => {
    await page.goto('/tools/optimize-pdf')
    await up(page, f)
    await outcome(page, `optimize__${n}`)
  })
  test(`text ${f}`, async ({ page }) => {
    await page.goto('/tools/pdf-extract-text')
    await up(page, f)
    await page
      .getByRole('button', { name: 'Extract text' })
      .click({ timeout: 3_000 })
      .catch(() => {})
    const box = page.getByLabel('Extracted text')
    const alert = page.getByRole('alert').filter({ hasText: /./ })
    const note = page.getByText(/no selectable text/)
    await expect(box.or(alert).or(note).first()).toBeVisible({ timeout: 8_000 })
    writeFileSync(
      join(OUT!, `text__${n}.txt`),
      (await box.count()) ? await box.inputValue() : await alert.or(note).first().innerText(),
    )
  })
}

test('merge all fixtures', async ({ page }) => {
  await page.goto('/tools/merge-pdf')
  const good = ['mixed.pdf', 'inherit.pdf', 'junkprefix.pdf', 'compressed.pdf', 'links.pdf']
  await page.locator('input[type=file]').setInputFiles(good.map((f) => join(FX!, f)))
  await page.getByRole('button', { name: /^Merge \d+ PDFs/ }).click()
  await outcome(page, 'merge__good')
  await page.goto('/tools/merge-pdf')
  await page
    .locator('input[type=file]')
    .setInputFiles(
      ['truncated.pdf', 'empty.pdf', 'enc_emptypw.pdf', 'links.pdf'].map((f) => join(FX!, f)),
    )
  const a = page.getByRole('alert').filter({ hasText: /./ })
  await expect(a.first()).toBeVisible()
  writeFileSync(join(OUT!, 'merge__bad.err.txt'), await a.first().innerText())
})
