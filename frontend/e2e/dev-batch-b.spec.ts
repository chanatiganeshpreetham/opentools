import { expect, test } from '@playwright/test'

test('hmac: RFC 4231 case 1 (hex key) and case 2 (text key) give the published values', async ({
  page,
}) => {
  await page.goto('/tools/hmac-generator')
  await page.getByLabel('Message', { exact: true }).fill('Hi There')
  await page.getByLabel('Key format').selectOption('hex')
  await page.getByLabel('Secret key').fill('0b'.repeat(20))
  await expect(page.getByTestId('hmac-hex')).toHaveText(
    'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7',
  )
  await page.getByLabel('Key format').selectOption('text')
  await page.getByLabel('Message', { exact: true }).fill('what do ya want for nothing?')
  await page.getByLabel('Secret key').fill('Jefe')
  await expect(page.getByTestId('hmac-hex')).toHaveText(
    '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843',
  )
  await page.getByLabel('Key format').selectOption('hex')
  await page.getByLabel('Secret key').fill('xyz')
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText('not valid hex')
})

test('number base: 2^64-1 and a negative, with fixed-width views and a bad digit message', async ({
  page,
}) => {
  await page.goto('/tools/number-base-converter')
  await page.getByLabel('Base of the number you typed').selectOption('16')
  await page.getByLabel('Number', { exact: true }).fill('0xFFFF_FFFF_FFFF_FFFF')
  await expect(page.getByTestId('base-10')).toHaveText('18446744073709551615')
  await expect(page.getByTestId('w-64')).toContainText('0xFFFFFFFFFFFFFFFF')
  await expect(page.getByTestId('w-32')).toHaveText('-')
  await page.getByLabel('Base of the number you typed').selectOption('10')
  await page.getByLabel('Number', { exact: true }).fill('-1')
  await expect(page.getByTestId('w-8')).toContainText('0xFF = 11111111')
  await page.getByLabel('Number', { exact: true }).fill('12a')
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText(
    '"a" is not a valid digit in base 10',
  )
})

test('password generator: length, classes and an error for no classes', async ({ page }) => {
  await page.goto('/tools/password-generator')
  await page.getByLabel('Length (1 to 256)').fill('30')
  await page.getByLabel('Symbols', { exact: true }).check()
  await page.getByRole('button', { name: 'Generate' }).click()
  const pw = await page.getByTestId('password').first().innerText()
  expect(pw).toHaveLength(30)
  expect(pw).toMatch(/[a-z]/)
  expect(pw).toMatch(/[A-Z]/)
  expect(pw).toMatch(/[0-9]/)
  expect(pw).toMatch(/[^a-zA-Z0-9]/)
  for (const l of ['Lowercase letters', 'Uppercase letters', 'Digits', 'Symbols'])
    await page.getByLabel(l, { exact: true }).uncheck()
  await page.getByRole('button', { name: 'Generate' }).click()
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText('at least one kind')
})

test('diff: changed words are marked inside a replaced line', async ({ page }) => {
  await page.goto('/tools/text-diff')
  await page.getByLabel('Original text').fill('the quick brown fox')
  await page.getByLabel('Changed text').fill('the quick red fox')
  await expect(page.locator('mark')).toHaveText(['brown', 'red'])
  await page.getByLabel('Highlight changed words').uncheck()
  await expect(page.locator('mark')).toHaveCount(0)
})
