import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

async function download(page: Page, name: RegExp) {
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name }).click(),
  ])
  return readFileSync((await dl.path()) as string)
}

// 1x1 white PNG: a valid image that contains no QR code.
const WHITE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

test('qr: a generated PNG is read back exactly by the reader tool (Unicode text)', async ({
  page,
}) => {
  const text = 'https://example.com/a?b=c&d=é 日本語 😀'
  await page.goto('/tools/qr-generator')
  await page.getByLabel('Text or link', { exact: true }).fill(text)
  await expect(page.getByRole('img', { name: 'Generated QR code' })).toBeVisible()
  const png = await download(page, /Download PNG/)
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  await page.goto('/tools/qr-reader')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'qr.png', mimeType: 'image/png', buffer: png })
  await expect(page.getByLabel('Text in the QR code')).toHaveValue(text)
  await expect(page.getByText('shown as text and not opened')).toBeVisible()
})

test('qr: the SVG download is a real SVG with the quiet zone', async ({ page }) => {
  await page.goto('/tools/qr-generator')
  await page.getByLabel('Text or link', { exact: true }).fill('svg')
  const svg = (await download(page, /Download SVG/)).toString('utf8')
  expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
  expect(svg).toContain('viewBox="0 0 29 29"') // version 1 (21 modules) + 2 * 4 quiet zone
  expect(svg).not.toContain('<script')
})

test('qr: Wi-Fi code carries the escaped payload; missing password and oversize text are explained', async ({
  page,
}) => {
  await page.goto('/tools/qr-generator')
  await page.getByLabel('What to put in the code').selectOption('wifi')
  await page.getByLabel('Network name (SSID)').fill('Café;Net')
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText('password')
  await page.getByLabel('Password', { exact: true }).fill('p:w')
  const png = await download(page, /Download PNG/)
  await page.goto('/tools/qr-reader')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'w.png', mimeType: 'image/png', buffer: png })
  await expect(page.getByLabel('Text in the QR code')).toHaveValue(
    String.raw`WIFI:T:WPA;S:Café\;Net;P:p\:w;;`,
  )
  await page.goto('/tools/qr-generator')
  await page.getByLabel('Text or link', { exact: true }).fill('x'.repeat(3000))
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText('2,331')
})

test('qr reader: an image without a code and a non-image file are handled', async ({ page }) => {
  await page.goto('/tools/qr-reader')
  const input = page.locator('input[type=file]')
  await input.setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: WHITE_PNG })
  await expect(page.getByText('No QR code was found in blank.png')).toBeVisible()
  await input.setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('hi'),
  })
  await expect(page.getByText(/Not accepted: notes.txt/)).toBeVisible()
})

test('format converter: JSON to YAML to TOML keeps data; errors show positions', async ({
  page,
}) => {
  await page.goto('/tools/data-format-converter')
  const input = page.getByLabel('Input (JSON)')
  await input.fill('{"name":"app","debug":"no","port":8080,"tags":["a","b"],"db":{"host":"x"}}')
  const out = page.getByLabel('Output (YAML)')
  await expect(out).toHaveValue(/debug: "no"/) // quoted, so YAML 1.1 readers keep the text
  await expect(out).toHaveValue(/port: 8080/)
  await page.getByLabel('To', { exact: true }).selectOption('toml')
  await expect(page.getByLabel('Output (TOML)')).toHaveValue(/debug = "no"/)
  await input.fill('{"a": null}')
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText('no null')
  await input.fill('{"a": ')
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText('Invalid JSON')
})

test('format converter: XML mapping, entity refusal and swap', async ({ page }) => {
  await page.goto('/tools/data-format-converter')
  await page.getByLabel('From', { exact: true }).selectOption('xml')
  await page.getByLabel('To', { exact: true }).selectOption('json')
  const input = page.getByLabel('Input (XML)')
  await input.fill('<a x="1"><b>t</b><b>u</b></a>')
  await expect(page.getByLabel('Output (JSON)')).toHaveValue(
    /"@x": "1"[\s\S]*"b": \[\s*"t",\s*"u"\s*\]/,
  )
  await input.fill('<!DOCTYPE d [<!ENTITY x "y">]><d>&x;</d>')
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText('entity')
  await input.fill('<a><b></a>')
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText('not well-formed')
  await input.fill('<a><b>1</b></a>')
  await page.getByRole('button', { name: 'Swap formats' }).click()
  await expect(page.getByLabel('Input (JSON)')).toHaveValue(/"a"/)
  await expect(page.getByLabel('Output (XML)')).toHaveValue(/<b>1<\/b>/)
})
