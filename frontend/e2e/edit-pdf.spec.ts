import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, test, type Page } from '@playwright/test'
import { exportAndRead, pdfText, pdfUpload, samplePdf, watch } from './pdfedit-helpers'

/** Touch devices open the dialog straight from the tool button; others use the Make signature button. */
async function openSignature(page: Page) {
  const dlg = page.getByRole('dialog', { name: 'Add your signature' })
  if (!(await dlg.isVisible())) await page.getByRole('button', { name: 'Make signature' }).click()
  await expect(dlg).toBeVisible()
}

test.describe('Edit PDF', () => {
  test('keyboard-only: add text with the toolbar, set exact numbers, download, original text intact', async ({
    page,
  }) => {
    const w = watch(page)
    await page.goto('/tools/edit-pdf')
    await expect(
      page.getByText(/does not edit (the )?text or pictures that are already in the PDF/).first(),
    ).toBeVisible()
    await page.locator('input[type=file]').setInputFiles(pdfUpload('in.pdf', await samplePdf(2)))
    await expect(page.getByRole('toolbar', { name: 'Editing tools' })).toBeVisible()
    // roving tabindex: exactly one tool is in the tab order
    await expect(page.locator('[data-tool][tabindex="0"]')).toHaveCount(1)
    const textBtn = page.locator('[data-tool=text]')
    await textBtn.focus()
    await page.keyboard.press('Enter')
    await expect(textBtn).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: /Place text on page 1/ }).focus()
    await page.keyboard.press('Enter')
    const box = page.getByLabel('Text', { exact: true })
    await expect(box).toBeFocused()
    await box.fill('Привет Ünï ệ')
    await expect(page.getByRole('status').first()).toContainText(/Text box added on page 1/)
    await page.getByLabel('Left').fill('100')
    await page.getByLabel('Top').fill('200')
    await page.getByLabel('Rotation (degrees)').fill('30')
    const out = await exportAndRead(page, 'Apply and download')
    const doc = await PDFDocument.load(out)
    expect(doc.getPageCount()).toBe(2)
    const text = await pdfText(out)
    expect(text[0]!).toContain('Original page 1')
    expect(text[0]!.replace(/\s+/g, '')).toContain('Привет\u00dcn\u00ef\u1ec7'.replace(/\s+/g, ''))
    expect(text[1]).toBe('Original page 2')
    w.expectClean()
  })

  test('mouse: draw a rectangle, undo, redo, download; output keeps the original text', async ({
    page,
  }) => {
    const w = watch(page)
    await page.goto('/tools/edit-pdf')
    await page.locator('input[type=file]').setInputFiles(pdfUpload('in.pdf', await samplePdf(1)))
    await page.locator('[data-tool=rect]').click()
    const svg = page.locator('svg[aria-label="Items on page 1"]')
    await expect(svg).toBeVisible()
    await svg.scrollIntoViewIfNeeded()
    const b = (await svg.boundingBox())!
    await page.mouse.move(b.x + 100, b.y + 100)
    await page.mouse.down()
    await page.mouse.move(b.x + 220, b.y + 180, { steps: 5 })
    await page.mouse.up()
    await expect(page.getByText('Added items (1)')).toBeVisible()
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    await expect(page.getByText('Added items (0)')).toBeVisible()
    await page.getByRole('button', { name: 'Redo', exact: true }).click()
    await expect(page.getByText('Added items (1)')).toBeVisible()
    const out = await exportAndRead(page, 'Apply and download')
    const doc = await PDFDocument.load(out)
    expect(doc.getPageCount()).toBe(1)
    expect((await pdfText(out))[0]!).toContain('Original page 1')
    w.expectClean()
  })

  test('works under the production Content-Security-Policy: fonts load from our own origin, no violations', async ({
    page,
  }) => {
    const csp =
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
    await page.route('**/*', async (route) => {
      const res = await route.fetch()
      await route.fulfill({
        response: res,
        headers: { ...res.headers(), 'content-security-policy': csp },
      })
    })
    const violations: string[] = []
    await page.exposeFunction('reportViolation', (m: string) => violations.push(m))
    await page.addInitScript(() => {
      document.addEventListener(
        'securitypolicyviolation',
        (e) =>
          void (window as unknown as { reportViolation: (m: string) => void }).reportViolation(
            `${e.violatedDirective} ${e.blockedURI}`,
          ),
      )
    })
    const fontFiles: string[] = []
    page.on('request', (r) => {
      if (r.url().includes('/fonts/')) fontFiles.push(r.url().split('/').pop() ?? '')
    })
    const w = watch(page)
    await page.goto('/tools/edit-pdf')
    await page.locator('input[type=file]').setInputFiles(pdfUpload('in.pdf', await samplePdf(1)))
    await page.locator('[data-tool=text]').click()
    await page.getByRole('button', { name: /Place text on page 1/ }).click()
    await page.getByLabel('Text', { exact: true }).fill('Ελληνικά Привет')
    await expect
      .poll(async () =>
        page.evaluate(
          () =>
            [...document.fonts].filter(
              (f) => f.family.includes('Noto Sans OT') && f.status === 'loaded',
            ).length,
        ),
      )
      .toBeGreaterThan(0)
    const out = await exportAndRead(page, 'Apply and download')
    expect((await pdfText(out))[0]!.replace(/\s+/g, '')).toContain('ΕλληνικάПривет')
    expect(violations).toEqual([])
    // only the Greek and Cyrillic regular files are fetched for this text, not all 28
    expect(new Set(fontFiles).size).toBeLessThanOrEqual(4)
    expect(fontFiles.length).toBeGreaterThan(0)
    w.expectClean()
  })

  test('keyboard moves and resizes the selected item by exact amounts; Delete removes it; Ctrl+Z restores it', async ({
    page,
  }) => {
    await page.goto('/tools/edit-pdf')
    await page.locator('input[type=file]').setInputFiles(pdfUpload('in.pdf', await samplePdf(1)))
    await page.locator('[data-tool=rect]').click()
    await page.getByRole('button', { name: /Place rectangle on page 1/ }).click()
    const left = page.getByLabel('Left', { exact: true })
    const x0 = Number(await left.inputValue())
    const item = page.locator('[data-oid]').first()
    await item.focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Shift+ArrowRight')
    expect(Number(await left.inputValue())).toBeCloseTo(x0 + 11, 1)
    const w0 = Number(await page.getByLabel('Width', { exact: true }).first().inputValue())
    await page.keyboard.press('Alt+ArrowRight')
    expect(
      Number(await page.getByLabel('Width', { exact: true }).first().inputValue()),
    ).toBeCloseTo(w0 + 1, 1)
    await page.keyboard.press(']')
    await expect(page.getByLabel('Rotation (degrees)')).toHaveValue('1')
    await page.keyboard.press('Delete')
    await expect(page.getByText('Added items (0)')).toBeVisible()
    await page.keyboard.press('Control+z')
    await expect(page.getByText('Added items (1)')).toBeVisible()
    await expect(page.getByRole('status').first()).toContainText(/Undo|restored|deleted/)
  })

  test('typed signature, Cover with the plain warning, and text under a Cover is still extractable', async ({
    page,
  }) => {
    const w = watch(page)
    await page.goto('/tools/edit-pdf')
    await page.locator('input[type=file]').setInputFiles(pdfUpload('in.pdf', await samplePdf(1)))
    await page.locator('[data-tool=signature]').click()
    await openSignature(page)
    const dlg = page.getByRole('dialog', { name: 'Add your signature' })
    await expect(dlg).toContainText('not a certificate-based (digital) signature')
    await dlg.getByRole('button', { name: 'Type' }).click()
    await dlg.getByLabel('Your name').fill('Ada Lovelace')
    await expect(dlg.getByLabel(/Remember this signature/)).not.toBeChecked()
    await dlg.getByRole('button', { name: 'Add to page' }).click()
    await expect(page.getByText(/Signature/).first()).toBeVisible()
    await page.locator('[data-tool=cover]').click()
    await page.getByRole('button', { name: /Place cover on page 1/ }).click()
    await expect(page.getByText(/still inside the file/).first()).toBeVisible()
    await expect(page.getByText(/This is not redaction/)).toBeVisible()
    const out = await exportAndRead(page, 'Apply and download')
    const t = (await pdfText(out))[0]!
    expect(t).toContain('Original page 1')
    expect(t.replace(/\s+/g, '')).toContain('AdaLovelace')
    await expect(page.getByText(/text or picture under a cover is still in the file/)).toBeVisible()
    // nothing was written to storage without the opt-in
    expect(await page.evaluate(() => localStorage.getItem('opentools.signature'))).toBeNull()
    w.expectClean()
  })

  test('saved signature is opt-in, local, and deletable', async ({ page }) => {
    await page.goto('/tools/sign-pdf')
    await page.locator('input[type=file]').setInputFiles(pdfUpload('in.pdf', await samplePdf(1)))
    const dlg = page.getByRole('dialog', { name: 'Add your signature' })
    await expect(dlg).toBeVisible()
    await dlg.getByRole('button', { name: 'Type' }).click()
    await dlg.getByLabel('Your name').fill('Grace')
    await dlg.getByLabel(/Remember this signature/).check()
    await dlg.getByRole('button', { name: 'Add to page' }).click()
    expect(await page.evaluate(() => localStorage.getItem('opentools.signature'))).toContain(
      'Grace',
    )
    await page.locator('[data-tool=signature]').click()
    await openSignature(page)
    await page.getByRole('button', { name: 'Delete saved signature' }).click()
    expect(await page.evaluate(() => localStorage.getItem('opentools.signature'))).toBeNull()
  })

  test('picture upload (PNG) is embedded; unsupported text is refused with the character named', async ({
    page,
  }) => {
    await page.goto('/tools/edit-pdf')
    await page.locator('input[type=file]').setInputFiles(pdfUpload('in.pdf', await samplePdf(1)))
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAAFUlEQVR4nGM8ISf3nwEJMCFzsAoAAGILAglBX1s1AAAAAElFTkSuQmCC',
      'base64',
    )
    await page
      .locator('input[aria-label="Choose a picture to add"]')
      .setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: png })
    await expect(page.getByText('Added items (1)')).toBeVisible()
    const out = await exportAndRead(page, 'Apply and download')
    const doc = await PDFDocument.load(out)
    const hasImage = doc.context
      .enumerateIndirectObjects()
      .some(
        ([, o]) =>
          'dict' in o && String((o as unknown as { dict: unknown }).dict).includes('/Image'),
      )
    expect(hasImage).toBe(true)
    await page.getByRole('button', { name: 'Back to editing' }).click()
    await page.locator('[data-tool=text]').click()
    await page.getByRole('button', { name: /Place text on page 1/ }).click()
    await page.getByLabel('Text', { exact: true }).fill('日本語')
    await expect(page.getByRole('alert').filter({ hasText: 'cannot be written' })).toBeVisible()
    await expect(page.getByRole('alert').filter({ hasText: /U\+65E5/ })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Apply and download' })).toBeDisabled()
  })
})

test.describe('Edit PDF on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true })
  test('no horizontal scroll at 360 px, controls reachable, touch-sized buttons', async ({
    page,
  }) => {
    const w = watch(page)
    await page.goto('/tools/edit-pdf')
    await page.locator('input[type=file]').setInputFiles(pdfUpload('in.pdf', await samplePdf(1)))
    await expect(page.getByRole('toolbar', { name: 'Editing tools' })).toBeVisible()
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(over).toBeLessThanOrEqual(0)
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('[data-editor] button, [data-editor] input:not([type=file])')]
        .filter((e) => {
          const r = e.getBoundingClientRect()
          return (
            r.width > 0 &&
            (r.height < 43.5 || r.width < 43.5) &&
            !(e as HTMLInputElement).type?.match(/checkbox|radio/)
          )
        })
        .map(
          (e) =>
            `${e.tagName} ${(e.textContent ?? '').slice(0, 20)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`,
        ),
    )
    expect(small).toEqual([])
    await page.locator('[data-tool=rect]').tap()
    await page.getByRole('button', { name: /Place rectangle on page 1/ }).tap()
    await expect(page.getByText('Added items (1)')).toBeVisible()
    w.expectClean()
  })
})
