import { expect, test, type Page } from '@playwright/test'

const open = (page: Page, id: string) => page.goto(`/tools/${id}`)

test.describe('360 px layout (QA D1)', () => {
  test.use({ viewport: { width: 360, height: 740 } })
  for (const id of ['url-encode', 'json-diff-patch']) {
    test(`${id} has no horizontal overflow and its selects fit the screen`, async ({ page }) => {
      await open(page, id)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.locator('select:visible').first()).toBeVisible()
      const m = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
        selects: Array.from(document.querySelectorAll('select'))
          .filter((s) => s.getClientRects().length > 0)
          .map((s) => {
            const r = s.getBoundingClientRect()
            return { left: r.left, right: r.right }
          }),
      }))
      expect(m.selects.length).toBeGreaterThan(0)
      expect(m.scroll).toBeLessThanOrEqual(m.client)
      for (const s of m.selects) {
        expect(s.left).toBeGreaterThanOrEqual(0)
        expect(s.right).toBeLessThanOrEqual(m.client)
      }
    })
  }
})

test.describe('drop guard (QA D12)', () => {
  const dropOn = (page: Page, selector: string) =>
    page.evaluate((sel) => {
      const target = document.querySelector(sel) as Element
      const out: Record<string, boolean> = {}
      for (const type of ['dragover', 'drop']) {
        const dt = new DataTransfer()
        dt.items.add(new File(['x'], 'a.pdf', { type: 'application/pdf' }))
        const ev = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt })
        // Dispatch on the target, then report whether anything cancelled it.
        target.dispatchEvent(ev)
        out[type] = ev.defaultPrevented
      }
      return out
    }, selector)

  test('a file dropped outside the drop zone is cancelled, so the browser cannot navigate', async ({
    page,
  }) => {
    await open(page, 'merge-pdf')
    await page.locator('[data-dropzone]').waitFor()
    expect(await dropOn(page, 'h1')).toEqual({ dragover: true, drop: true })
    expect(await dropOn(page, 'body')).toEqual({ dragover: true, drop: true })
  })

  test('a native file input is left alone, and text drags are not touched', async ({ page }) => {
    await open(page, 'json-formatter')
    await page.locator('input[type=file]').waitFor({ state: 'attached' })
    expect(await dropOn(page, 'input[type=file]')).toEqual({ dragover: false, drop: false })
    const textDrag = await page.evaluate(() => {
      const dt = new DataTransfer()
      dt.setData('text/plain', 'hello')
      const ev = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })
      document.querySelector('h1')?.dispatchEvent(ev)
      return ev.defaultPrevented
    })
    expect(textDrag).toBe(false)
  })

  test('the drop zone still receives a dropped file', async ({ page }) => {
    await open(page, 'merge-pdf')
    await page.locator('[data-dropzone]').waitFor()
    const handled = await page.evaluate(() => {
      const zone = document.querySelector('[data-dropzone]') as Element
      const dt = new DataTransfer()
      dt.items.add(new File(['x'], 'a.txt', { type: 'text/plain' }))
      const ev = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })
      zone.dispatchEvent(ev)
      return ev.defaultPrevented
    })
    expect(handled).toBe(true) // the zone itself cancels it and reads the file
    await expect(page.getByText('Not accepted: a.txt')).toBeVisible() // the zone itself handled the drop
  })
})

test('JSON formatter shows Working... and stays responsive on a large input (QA D6)', async ({
  page,
}) => {
  await open(page, 'json-formatter')
  const arr = Array.from({ length: 70_000 }, (_, i) => ({
    id: i,
    name: `item${i}`,
    ok: i % 2 === 0,
    v: i * 1.5,
  }))
  const buf = Buffer.from(JSON.stringify(arr))
  await page.evaluate(() => {
    const w = window as unknown as { __max: number; __sawWorking: boolean }
    w.__max = 0
    w.__sawWorking = false
    let last = performance.now()
    setInterval(() => {
      const n = performance.now()
      w.__max = Math.max(w.__max, n - last - 20)
      last = n
    }, 20)
    new MutationObserver(() => {
      if (document.querySelector('[data-testid=json-working]')) w.__sawWorking = true
    }).observe(document.body, { childList: true, subtree: true })
  })
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'big.json', mimeType: 'application/json', buffer: buf })
  await expect(page.getByText('Valid JSON.', { exact: true })).toBeVisible({ timeout: 60_000 })
  expect(
    await page.evaluate(() => (window as unknown as { __sawWorking: boolean }).__sawWorking),
  ).toBe(true)
  await expect(page.getByTestId('json-working')).toHaveCount(0)
  await expect(page.getByText(/Large input/)).toBeVisible()
  await expect(page.getByTestId('output-truncated')).toBeVisible()
  const stall = await page.evaluate(() => (window as unknown as { __max: number }).__max)
  console.log(`json-formatter 3.7 MB longest main-thread stall: ${Math.round(stall)} ms`)
  expect(stall).toBeLessThan(4000) // was about 8,000 ms before the fix
  // Copy/Download use the whole result, not the preview.
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Download formatted.json/ }).click(),
  ])
  const { readFile } = await import('node:fs/promises')
  const text = (await readFile((await dl.path()) as string)).toString('utf8')
  expect(JSON.parse(text)).toHaveLength(70_000)
})

test('unit converter reads 1,5 as 1.5 and refuses ambiguous input (QA D2)', async ({ page }) => {
  await open(page, 'unit-converter')
  await page.getByLabel('Quantity', { exact: true }).selectOption({ label: 'Temperature' })
  await page.getByLabel('From', { exact: true }).selectOption({ label: 'degree Celsius' })
  await page.getByLabel('To', { exact: true }).selectOption({ label: 'degree Fahrenheit' })
  await page.getByLabel('Value', { exact: true }).fill('1,5')
  await expect(page.getByTestId('unit-result')).toHaveText('34.7')
  await page.getByLabel('Value', { exact: true }).fill('1,234')
  await expect(page.getByRole('alert')).toContainText('could mean')
  await page.getByLabel('Value', { exact: true }).fill('1,2,3')
  await expect(page.getByRole('alert')).toContainText('Could not read this number')
})

test('timestamp converter only notes a missing offset when there is none (QA D3)', async ({
  page,
}) => {
  await open(page, 'timestamp-converter')
  const input = page.getByLabel('Unix time or date')
  await input.fill('2024-02-29T12:00:00Z')
  await expect(page.getByText('The offset in the text was used.')).toBeVisible()
  await expect(page.getByText(/No offset in the text/)).toHaveCount(0)
  await input.fill('2024-02-29T12:00:00+01:00')
  await expect(page.getByText('The offset in the text was used.')).toBeVisible()
  await expect(page.getByText(/No offset in the text/)).toHaveCount(0)
  await input.fill('2024-02-29 12:00:00')
  await expect(page.getByText(/No offset in the text/)).toBeVisible()
})

test('base64 defaults to standard padded output; URL-safe is a choice (QA D7)', async ({
  page,
}) => {
  await open(page, 'base64')
  await page.getByLabel('Text', { exact: true }).fill('Héllo, 世界 😀 ~?>')
  await expect(page.getByLabel('Base64', { exact: true })).toHaveValue(
    'SMOpbGxvLCDkuJbnlYwg8J+YgCB+Pz4=',
  )
  await page.getByLabel('URL-safe alphabet (- and _)').check()
  await page.getByLabel('Include = padding').uncheck()
  await expect(page.getByLabel('Base64', { exact: true })).toHaveValue(
    'SMOpbGxvLCDkuJbnlYwg8J-YgCB-Pz4',
  )
})

test('uuid v7 values from one click are in order (QA D15)', async ({ page }) => {
  await open(page, 'uuid-generator')
  await page.getByLabel('Version').selectOption({ label: 'v7 (time-ordered)' })
  await page.getByLabel(/How many/).fill('1000')
  await page.getByRole('button', { name: 'Generate' }).click()
  const list = (await page.getByLabel('UUIDs', { exact: true }).inputValue()).split('\n')
  expect(list).toHaveLength(1000)
  expect(list.every((u, i) => i === 0 || (list[i - 1] as string) < u)).toBe(true)
})

test('markdown preview: task checkboxes are named, exported HTML keeps h1 (QA D14)', async ({
  page,
}) => {
  await open(page, 'markdown-preview')
  await page.getByLabel('Markdown', { exact: true }).fill('# Title\n\n- [x] two\n- [ ] three\n')
  await expect(page.getByRole('checkbox', { name: 'Completed: two' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Not completed: three' })).toBeVisible()
  await expect(page.getByLabel('HTML', { exact: true })).toHaveValue(/<h1>Title<\/h1>/)
})
