import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
const tools = (
  JSON.parse(readFileSync('src/generated/tools.json', 'utf8')) as { id: string }[]
).map((t) => t.id)
test('visible file inputs are >=44px tall at 360px', async ({ page }) => {
  test.setTimeout(240000)
  await page.setViewportSize({ width: 360, height: 740 })
  const bad: string[] = []
  for (const id of tools) {
    await page.goto(`/tools/${id}`)
    await page.getByRole('heading', { level: 1 }).waitFor()
    await page.waitForTimeout(150)
    const r = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLInputElement>('input[type=file]')]
        .filter((e) => !e.classList.contains('sr-only'))
        .map((e) => Math.round(e.getBoundingClientRect().height)),
    )
    for (const h of r) if (h < 44) bad.push(`${id}:${h}`)
  }
  expect(bad).toEqual([])
})
