// Reviewer exploration driver for adversarial images (env REVIEW_IMG, REVIEW_IMGOUT). Skipped unless set.
import { expect, test, type Page } from '@playwright/test'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const IN = process.env.REVIEW_IMG
const OUT = process.env.REVIEW_IMGOUT
test.skip(!IN || !OUT)
test.describe.configure({ timeout: 40_000 })
const files = IN ? readdirSync(IN) : []

async function outcome(page: Page, tag: string) {
  const dl = page.getByRole('button', { name: /^Download / }).first()
  const alert = page.getByRole('alert').filter({ hasText: /./ }).first()
  await expect(dl.or(alert)).toBeVisible({ timeout: 15_000 })
  const note = await page.locator('main').innerText()
  writeFileSync(join(OUT!, `${tag}.txt`), note.slice(0, 600))
  if (await dl.isVisible()) {
    const [d] = await Promise.all([page.waitForEvent('download'), dl.click()])
    writeFileSync(join(OUT!, `${tag}.bin`), readFileSync((await d.path()) as string))
  }
}
const ops: [string, string, (p: Page) => Promise<void>][] = [
  [
    'convert-image',
    'jpeg',
    async (p) => {
      await p.getByLabel('Convert to').selectOption('jpeg')
      await p.getByRole('button', { name: 'Convert images' }).click()
    },
  ],
  [
    'convert-image',
    'png',
    async (p) => {
      await p.getByLabel('Convert to').selectOption('png')
      await p.getByRole('button', { name: 'Convert images' }).click()
    },
  ],
  [
    'remove-image-metadata',
    'strip',
    async (p) => {
      await p.getByRole('button', { name: 'Remove metadata' }).click()
    },
  ],
  [
    'resize-image',
    'w10',
    async (p) => {
      await p.getByLabel('Width (px)').fill('10')
      await p.getByRole('button', { name: 'Resize images' }).click()
    },
  ],
]
for (const f of files)
  for (const [id, tag, run] of ops)
    test(`${id} ${tag} ${f}`, async ({ page }) => {
      await page.goto(`/tools/${id}`)
      await page.locator('input[type=file]').setInputFiles(join(IN!, f))
      await run(page)
      await outcome(page, `${id}__${tag}__${f}`)
    })
