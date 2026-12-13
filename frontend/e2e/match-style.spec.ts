import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont } from '@cantoo/pdf-lib'
import { expect, test, type Page } from '@playwright/test'
import { exportAndRead, pdfUpload, textItemInfo, watch } from './pdfedit-helpers'

type Std = keyof typeof StandardFonts
interface Case {
  std: Std
  size: number
  color: [number, number, number]
  bg?: [number, number, number]
  rotate: 0 | 90 | 180 | 270
  family: 'noto' | 'times' | 'courier'
  bold: boolean
  italic: boolean
}

const FONTS: Pick<Case, 'std' | 'family' | 'bold' | 'italic'>[] = [
  { std: 'Helvetica', family: 'noto', bold: false, italic: false },
  { std: 'HelveticaBold', family: 'noto', bold: true, italic: false },
  { std: 'HelveticaOblique', family: 'noto', bold: false, italic: true },
  { std: 'TimesRoman', family: 'times', bold: false, italic: false },
  { std: 'TimesRomanBoldItalic', family: 'times', bold: true, italic: true },
  { std: 'Courier', family: 'courier', bold: false, italic: false },
  { std: 'CourierBold', family: 'courier', bold: true, italic: false },
]
const COLOURS: [number, number, number][] = [
  [0, 0, 0],
  [220, 30, 30],
  [0, 128, 0],
  [30, 60, 200],
  [255, 165, 0],
  [90, 90, 90],
  [26, 26, 26],
]
const SIZES = [9, 10, 12, 14, 18, 24, 36]

function cases(): Case[] {
  const out: Case[] = []
  for (let i = 0; i < 28; i++) {
    const f = FONTS[i % FONTS.length]!
    const light = i % 7 === 6
    out.push({
      ...f,
      size: SIZES[(i * 3) % SIZES.length]!,
      color: light ? [240, 240, 240] : COLOURS[i % COLOURS.length]!,
      ...(light ? { bg: [20, 30, 60] as [number, number, number] } : {}),
      rotate: ([0, 90, 180, 270] as const)[i % 4]!,
    })
  }
  return out
}

async function fixture(cs: Case[]) {
  const doc = await PDFDocument.create()
  const fonts = new Map<Std, PDFFont>()
  for (const c of cs)
    if (!fonts.has(c.std)) fonts.set(c.std, await doc.embedFont(StandardFonts[c.std]))
  for (const c of cs) {
    const p = doc.addPage([400, 300])
    if (c.bg)
      p.drawRectangle({
        x: 0,
        y: 0,
        width: 400,
        height: 300,
        color: rgb(c.bg[0] / 255, c.bg[1] / 255, c.bg[2] / 255),
      })
    p.setRotation(degrees(c.rotate))
    p.drawText('Match this text', {
      x: 40,
      y: 150,
      size: c.size,
      font: fonts.get(c.std)!,
      color: rgb(c.color[0] / 255, c.color[1] / 255, c.color[2] / 255),
    })
  }
  return Buffer.from(await doc.save())
}

const parseHex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))

async function open(page: Page, buf: Buffer) {
  await page.goto('/tools/edit-pdf')
  await page.locator('input[type=file]').setInputFiles(pdfUpload('in.pdf', buf))
  await expect(page.getByRole('toolbar', { name: 'Editing tools' })).toBeVisible()
}
const targetPage = (page: Page, n: number) => page.locator('#ed-page').fill(String(n))

test.describe('Match style', () => {
  test('keyboard pick on 28 fixtures (fonts, sizes, colours, light on dark, rotations): measured size and colour error', async ({
    page,
  }) => {
    test.setTimeout(240_000)
    const cs = cases()
    const w = watch(page)
    await open(page, await fixture(cs))
    let worstColour = 0
    let worstSize = 0
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i]!
      await targetPage(page, i + 1)
      await page.locator('[data-tool=match]').focus()
      await page.keyboard.press('Enter')
      await page.getByRole('button', { name: 'Pick from page text' }).press('Enter')
      const run = page.locator(`[data-run-page="${i}"] button[data-run]`).first()
      await expect(run).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('status').first()).toContainText(
        /Picked: .*colour #[0-9a-f]{6}/,
        { timeout: 15_000 },
      )
      await page.getByRole('button', { name: /Place text on page/ }).click()
      const hex = await page.getByLabel('Text colour', { exact: true }).inputValue()
      const size = Number(await page.getByLabel('Size', { exact: true }).inputValue())
      const err = Math.max(...parseHex(hex).map((v, k) => Math.abs(v - c.color[k]!)))
      worstColour = Math.max(worstColour, err)
      worstSize = Math.max(worstSize, Math.abs(size - c.size))
      expect(Math.abs(size - c.size), `case ${i} size`).toBeLessThanOrEqual(0.5)
      expect(
        await page.getByLabel('Font', { exact: true }).inputValue(),
        `case ${i} family ${c.std}`,
      ).toBe(c.family)
      expect(await page.getByLabel('Bold', { exact: true }).isChecked(), `case ${i} bold`).toBe(
        c.bold,
      )
      expect(await page.getByLabel('Italic', { exact: true }).isChecked(), `case ${i} italic`).toBe(
        c.italic,
      )
      expect(err, `case ${i} colour ${hex} vs ${c.color}`).toBeLessThanOrEqual(24)
      await page.getByRole('button', { name: 'Delete', exact: true }).click()
      await page.locator('[data-tool=select]').click()
    }
    console.log(
      `MATCH measured: ${cs.length} cases, worst size error ${worstSize} pt, worst per-channel colour error ${worstColour} of 255`,
    )
    w.expectClean()
  })

  test('mouse click pick, apply to a new text box, download: pdf.js reads size and the font is the closest match', async ({
    page,
  }) => {
    const w = watch(page)
    await open(
      page,
      await fixture([
        {
          std: 'HelveticaBold',
          size: 18,
          color: [220, 30, 30],
          rotate: 0,
          family: 'noto',
          bold: true,
          italic: false,
        },
      ]),
    )
    await page.locator('[data-tool=match]').click()
    await expect(page.getByText(/Eyedropper: click text on the page/).first()).toBeVisible()
    const run = page.locator('[data-run]').first()
    await run.scrollIntoViewIfNeeded()
    await run.click()
    await expect(page.getByRole('status').first()).toContainText(
      'Picked: Helvetica-Bold, 18 pt, bold, colour #',
    )
    await expect(page.getByRole('region', { name: 'Picked style' })).toContainText(
      'Helvetica-Bold (read only)',
    )
    await expect(page.getByRole('region', { name: 'Picked style' })).toContainText('Noto Sans bold')
    await expect(page.getByRole('region', { name: 'Picked style' })).toContainText(
      'not the original font',
    )
    await page.getByRole('button', { name: /Place text on page 1/ }).click()
    await expect(page.getByText(/Closest match to/)).toContainText('Helvetica-Bold')
    await page.getByLabel('Text', { exact: true }).fill('New text')
    const out = await exportAndRead(page, 'Apply and download')
    const it = await textItemInfo(out, 1, 'New text')
    expect(it).not.toBeNull()
    expect(Math.abs(it!.size - 18)).toBeLessThanOrEqual(0.5)
    const doc = await PDFDocument.load(out)
    const content = Buffer.from(
      (
        doc.getPage(0).node.Contents() as unknown as {
          asArray?: () => { getContents?: () => Uint8Array }[]
        }
      )
        .asArray?.()
        .map((s) => Buffer.from(s.getContents?.() ?? []).toString('latin1'))
        .join('\n') ?? '',
      'latin1',
    ).toString()
    void content
    w.expectClean()
  })

  test('Escape cancels; the style list shows distinct page styles with colour and applies one', async ({
    page,
  }) => {
    await open(
      page,
      await fixture([
        {
          std: 'TimesRomanBoldItalic',
          size: 24,
          color: [0, 128, 0],
          rotate: 0,
          family: 'times',
          bold: true,
          italic: true,
        },
      ]),
    )
    await page.locator('[data-tool=text]').click()
    await page.getByRole('button', { name: 'Pick from page text' }).click()
    await expect(page.locator('[data-run]').first()).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('status').first()).toContainText('Match style cancelled')
    await expect(page.locator('[data-tool=select]')).toHaveAttribute('aria-pressed', 'true')
    await page.getByText('Text style of page 1').click()
    const row = page.getByRole('button', {
      name: /Use style: .*Times-BoldItalic, 24 pt, bold, italic, colour #/,
    })
    await expect(row).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText(/closest match Times bold italic/)).toBeVisible()
    await row.click()
    await page.getByRole('button', { name: /Place text on page 1/ }).click()
    expect(await page.getByLabel('Font', { exact: true }).inputValue()).toBe('times')
    expect(await page.getByLabel('Bold', { exact: true }).isChecked()).toBe(true)
    const hex = await page.getByLabel('Text colour', { exact: true }).inputValue()
    expect(
      Math.max(...parseHex(hex).map((v, k) => Math.abs(v - [0, 128, 0][k]!))),
    ).toBeLessThanOrEqual(24)
  })

  test('scanned page (no text): clicking the page picks a pixel colour', async ({ page }) => {
    const doc = await PDFDocument.create()
    const p = doc.addPage([300, 200])
    p.drawRectangle({
      x: 50,
      y: 50,
      width: 100,
      height: 100,
      color: rgb(30 / 255, 60 / 255, 200 / 255),
    })
    await open(page, Buffer.from(await doc.save()))
    await page.locator('[data-tool=match]').click()
    await page.getByRole('button', { name: 'Pick from page text' }).click()
    await expect(page.getByRole('status').first()).toContainText('No text found on page 1', {
      timeout: 10_000,
    })
    const layer = page.locator('[data-run-page="0"]')
    const b = (await layer.boundingBox())!
    // the blue square spans x 50..150, y 50..150 (display units, top-left origin); the zoom is fit width
    const k = b.width / 300
    await layer.click({ position: { x: 100 * k, y: 100 * k } })
    await expect(page.getByRole('status').first()).toContainText(/Picked colour #[0-9a-f]{6}/)
    const got = (await page.getByRole('status').first().textContent())!.match(/#[0-9a-f]{6}/)![0]
    expect(
      Math.max(...parseHex(got).map((v, i) => Math.abs(v - [30, 60, 200][i]!))),
    ).toBeLessThanOrEqual(6)
  })
})

test.describe('Match style on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true })
  test('tap picks, no horizontal scroll at 360 px with the tool and the list open', async ({
    page,
  }) => {
    const w = watch(page)
    await open(
      page,
      await fixture([
        {
          std: 'Courier',
          size: 14,
          color: [30, 60, 200],
          rotate: 90,
          family: 'courier',
          bold: false,
          italic: false,
        },
      ]),
    )
    await page.locator('[data-tool=match]').tap()
    await page.getByText('Text style of page 1').tap()
    const run = page.locator('[data-run]').first()
    await run.scrollIntoViewIfNeeded()
    await run.tap()
    await expect(page.getByRole('status').first()).toContainText(/Picked: Courier, 14 pt, colour #/)
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0)
    w.expectClean()
  })
})
