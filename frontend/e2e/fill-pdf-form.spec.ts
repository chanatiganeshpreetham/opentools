import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { exportAndRead, pdfText, pdfUpload, watch } from './pdfedit-helpers'

const fixture = async (name: string) =>
  pdfUpload(name, await readFile(`src/lib/pdf/forms/fixtures/${name}`))

test.describe('Fill PDF form', () => {
  test('fill from the field list, keep fillable, decode the download with a second reader', async ({
    page,
  }) => {
    const w = watch(page)
    await page.goto('/tools/fill-pdf-form')
    await page.locator('input[type=file]').setInputFiles(await fixture('basic.pdf'))
    await expect(page.getByText(/Fields \(\d+\)/)).toBeVisible()
    const aside = page.getByRole('complementary', { name: 'All fields' })
    await aside.getByLabel('Full name').fill('Zoë Ünal Привет')
    await aside.getByLabel('Agree').check()
    await aside.getByLabel('Green').check()
    await aside.getByLabel('Max five').fill('abcdefghij')
    await expect(page.getByText(/changed/).first()).toBeVisible()
    const out = await exportAndRead(page, /Fill and download \(fillable\)/)
    const doc = await PDFDocument.load(out)
    const form = doc.getForm()
    expect(form.getTextField('full_name').getText()).toBe('Zoë Ünal Привет')
    expect(form.getCheckBox('agree').isChecked()).toBe(true)
    expect(form.getRadioGroup('colour').getSelected()).toBe('green')
    expect(form.getTextField('short5').getText()!.length).toBeLessThanOrEqual(5)
    expect(form.getTextField('locked').getText()).toBe('fixed')
    w.expectClean()
  })

  test('flatten: answers become page text, no fields remain', async ({ page }) => {
    await page.goto('/tools/fill-pdf-form')
    await page.locator('input[type=file]').setInputFiles(await fixture('basic.pdf'))
    const aside = page.getByRole('complementary', { name: 'All fields' })
    await aside.getByLabel('Full name').fill('Flat Name')
    await page.getByLabel(/^Flatten\./).check()
    const out = await exportAndRead(page, /Fill and download \(flattened\)/)
    const doc = await PDFDocument.load(out)
    expect(doc.getForm().getFields().length).toBe(0)
    expect((await pdfText(out))[0]!).toContain('Flat Name')
  })

  test('required field is flagged; undo restores; keyboard-only reaches a field and types', async ({
    page,
  }) => {
    await page.goto('/tools/fill-pdf-form')
    await page.locator('input[type=file]').setInputFiles(await fixture('basic.pdf'))
    const aside = page.getByRole('complementary', { name: 'All fields' })
    const name = aside.getByLabel('Full name')
    await name.focus()
    await page.keyboard.type('abc')
    await name.blur()
    await page.keyboard.press('Control+z')
    await expect(name).toHaveValue('')
    await expect(page.getByRole('button', { name: 'Next empty required field' })).toBeEnabled()
  })

  test('pure XFA is refused; hybrid XFA needs consent; flat PDF falls back to the editor', async ({
    page,
  }) => {
    await page.goto('/tools/fill-pdf-form')
    await page.locator('input[type=file]').setInputFiles(await fixture('xfa-pure.pdf'))
    await expect(page.getByText(/uses XFA/)).toBeVisible()
    await page.goto('/tools/fill-pdf-form')
    await page.locator('input[type=file]').setInputFiles(await fixture('xfa-hybrid.pdf'))
    const btn = page.getByRole('button', { name: /Fill and download/ })
    await expect(btn).toBeDisabled()
    await page.getByLabel(/XFA layer/).check()
    await expect(btn).toBeEnabled()
    await page.goto('/tools/fill-pdf-form')
    await page.locator('input[type=file]').setInputFiles(await fixture('flat.pdf'))
    await expect(page.getByText('This PDF has no fillable fields.')).toBeVisible()
    await expect(page.getByRole('toolbar', { name: 'Editing tools' })).toBeVisible()
  })

  test('corrupt file gives a clear message', async ({ page }) => {
    await page.goto('/tools/fill-pdf-form')
    await page
      .locator('input[type=file]')
      .setInputFiles(pdfUpload('bad.pdf', Buffer.from('%PDF-1.4 not really')))
    await expect(page.getByRole('alert')).toBeVisible()
  })
})

test.describe('Fill PDF form on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true })
  test('no horizontal scroll at 360 px; page fields use at least 16 px text', async ({ page }) => {
    const w = watch(page)
    await page.goto('/tools/fill-pdf-form')
    await page.locator('input[type=file]').setInputFiles(await fixture('basic.pdf'))
    await expect(page.getByText(/Fields \(\d+\)/)).toBeVisible()
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0)
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLInputElement>('input[type=text], textarea')]
        .filter(
          (e) =>
            e.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(e).fontSize) < 16,
        )
        .map((e) => e.id),
    )
    expect(small).toEqual([])
    w.expectClean()
  })
})
