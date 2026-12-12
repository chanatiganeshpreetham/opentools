import { expect, test, type Page } from '@playwright/test'

const open = (page: Page, id: string) => page.goto(`/tools/${id}`)
const exact = (page: Page, label: string) => page.getByLabel(label, { exact: true })

const JWT_IO =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'

test('jwt: decodes claims, verifies with the right secret, rejects a wrong one', async ({
  page,
}) => {
  await open(page, 'jwt-decoder')
  await exact(page, 'JSON Web Token (JWT)').fill(JWT_IO)
  await expect(exact(page, 'Payload')).toHaveValue(/"name": "John Doe"/)
  await expect(exact(page, 'Header')).toHaveValue(/"alg": "HS256"/)
  await expect(page.getByRole('cell', { name: '2018-01-18T01:30:22.000Z' })).toBeVisible()
  await expect(page.getByText('Signature not checked')).toBeVisible()
  await exact(page, 'Key to check the signature (optional)').fill('your-256-bit-secret')
  await expect(page.getByRole('status').filter({ hasText: 'Signature valid.' })).toBeVisible()
  await exact(page, 'Key to check the signature (optional)').fill('wrong-secret')
  await expect(page.getByRole('status').filter({ hasText: 'Signature invalid.' })).toBeVisible()
  await expect(page.getByText('Signature valid.')).toHaveCount(0)
})

test('jwt: an unsigned token is never shown as valid; malformed input gives a message', async ({
  page,
}) => {
  await open(page, 'jwt-decoder')
  const b = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  await exact(page, 'JSON Web Token (JWT)').fill(`${b({ alg: 'none' })}.${b({ admin: true })}.`)
  await expect(page.getByText(/Unsigned token/)).toBeVisible()
  await expect(page.getByText('Signature valid.')).toHaveCount(0)
  await exact(page, 'JSON Web Token (JWT)').fill('abc.def')
  await expect(page.getByRole('alert').filter({ hasText: '3 parts' })).toBeVisible()
})

test('timestamp: seconds, milliseconds, zones and DST are converted correctly', async ({
  page,
}) => {
  await open(page, 'timestamp-converter')
  await exact(page, 'Time zone').fill('America/New_York')
  await exact(page, 'Unix time or date').fill('1700000000')
  const row = (name: string) =>
    page.locator('dt', { hasText: name }).locator('xpath=following-sibling::dd')
  await expect(row('UTC (ISO 8601)')).toHaveText('2023-11-14T22:13:20.000Z')
  await expect(row('America/New_York')).toHaveText('2023-11-14T17:13:20.000-05:00')
  await exact(page, 'Unix time or date').fill('1700000000123')
  await expect(row('Unix seconds')).toHaveText('1700000000')
  await expect(page.getByText('Read as milliseconds (auto-detected).')).toBeVisible()
  await exact(page, 'Unix time or date').fill('2024-03-10 02:30:00')
  await expect(page.getByText(/does not exist/)).toBeVisible()
  await exact(page, 'Unix time or date').fill('2024-03-10T12:00:00Z')
  await expect(row('Unix seconds')).toHaveText('1710072000')
  await expect(row('America/New_York')).toHaveText('2024-03-10T08:00:00.000-04:00')
  await exact(page, 'Unix time or date').fill('2023-02-29')
  await expect(page.getByRole('alert').filter({ hasText: 'no day 29' })).toBeVisible()
  await exact(page, 'Time zone').fill('Mars/Base')
  await expect(page.getByRole('alert').filter({ hasText: 'not a time zone' })).toBeVisible()
})

test('colour: converts formats, flags gamut, and computes WCAG contrast', async ({ page }) => {
  await open(page, 'color-converter')
  await exact(page, 'Colour').fill('#1d4ed8')
  const val = (k: string) =>
    page
      .locator('dt', { hasText: new RegExp(`^${k}$`) })
      .locator('xpath=following-sibling::dd//code')
  await expect(val('RGB')).toHaveText('rgb(29 78 216)')
  await expect(val('HSL')).toHaveText('hsl(224.3 76.3% 48%)')
  await exact(page, 'Colour').fill('hsl(120 100% 50%)')
  await expect(val('HEX')).toHaveText('#00ff00')
  await exact(page, 'Colour').fill('oklch(70% 0.4 150)')
  await expect(page.getByText(/This colour is outside the sRGB gamut/)).toBeVisible()
  await exact(page, 'Colour').fill('nonsense')
  await expect(page.getByRole('alert').first()).toBeVisible()
  await exact(page, 'Colour').fill('#767676')
  await exact(page, 'Background colour').fill('#ffffff')
  await expect(page.getByText('Contrast ratio 4.54:1')).toBeVisible()
  await exact(page, 'Colour').fill('#777777')
  await expect(page.getByText('Contrast ratio 4.48:1')).toBeVisible()
})
