import { expect, test } from '@playwright/test'

const alert = (page: import('@playwright/test').Page) =>
  page.getByRole('alert').filter({ hasText: /./ })

test('time zones: spring-forward gap, fall-back overlap and the later choice', async ({ page }) => {
  await page.goto('/tools/timezone-converter')
  await page.getByLabel('From time zone').selectOption('America/New_York')
  await page.getByLabel('Date').fill('2024-03-10')
  await page.getByLabel(/Time \(24-hour\)/).fill('02:30')
  await expect(page.getByText(/does not exist in America\/New_York/)).toBeVisible()
  await expect(page.getByTestId('tz-UTC')).toHaveText('2024-03-10 07:30')
  await expect(page.getByTestId('tz-Asia/Kolkata')).toHaveText('2024-03-10 13:00')

  await page.getByLabel('Date').fill('2024-11-03')
  await page.getByLabel(/Time \(24-hour\)/).fill('01:30')
  await expect(page.getByText(/happens twice/).first()).toBeVisible()
  await expect(page.getByTestId('tz-UTC')).toHaveText('2024-11-03 05:30')
  await page.getByLabel('This time happens twice. Which one?').selectOption('later')
  await expect(page.getByTestId('tz-UTC')).toHaveText('2024-11-03 06:30')

  await page.getByLabel('Date').fill('2024-07-01')
  await page.getByLabel(/Time \(24-hour\)/).fill('09:00')
  await page.getByLabel('From time zone').selectOption('Pacific/Auckland')
  await expect(page.getByTestId('tz-America/New_York')).toContainText('2024-06-30 17:00')
  await expect(page.getByTestId('tz-America/New_York')).toContainText('-1 day')
  await page.getByLabel('Add a time zone').fill('Australia/Lord_Howe')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByTestId('tz-Australia/Lord_Howe')).toBeVisible()
  await page.getByRole('button', { name: 'Remove Australia/Lord_Howe' }).click()
  await expect(page.getByTestId('tz-Australia/Lord_Howe')).toHaveCount(0)
  await page.getByLabel('Add a time zone').fill('Mars/Olympus')
  await expect(page.getByText(/not a time zone name/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeDisabled()
})

test('BMI: result, WHO category and limitation note; invalid heights explained', async ({
  page,
}) => {
  await page.goto('/tools/bmi-calculator')
  await page.getByLabel('Weight (kg)').fill('70')
  await page.getByLabel('Height (cm)').fill('175')
  await expect(page.getByTestId('bmi-value')).toHaveText('22.9')
  await expect(page.getByTestId('bmi-category')).toContainText('Normal range')
  await expect(page.getByText(/not medical advice/).first()).toBeVisible()
  await page.getByLabel('Units').selectOption('imperial')
  await page.getByLabel('Weight (lb)').fill('154')
  await page.getByLabel('Height: feet').fill('5')
  await page.getByLabel('Height: inches').fill('9')
  await expect(page.getByTestId('bmi-value')).toHaveText('22.7')
  await page.getByLabel('Height: feet').fill('0')
  await page.getByLabel('Height: inches').fill('3')
  await expect(alert(page)).toContainText('between 50 cm')
})

test('discount and tip calculators give exact cents and explain uneven splits', async ({
  page,
}) => {
  await page.goto('/tools/discount-calculator')
  await page.getByLabel('Original price').fill('19.99')
  await page.getByLabel('Discount (%)', { exact: true }).fill('15')
  await page.getByLabel(/Sales tax/).fill('8.875')
  await expect(page.getByTestId('disc-sale')).toHaveText('16.99')
  await expect(page.getByTestId('disc-tax')).toHaveText('+ 1.51')
  await expect(page.getByTestId('disc-total')).toHaveText('18.50')
  await page.getByLabel('Discount (%)', { exact: true }).fill('120')
  await expect(alert(page)).toContainText('too large')
  await page.getByLabel('What do you want to find?').selectOption('original')
  await page.getByLabel('Sale price', { exact: true }).fill('75')
  await page.getByLabel('Discount (%)', { exact: true }).fill('25')
  await expect(page.getByTestId('disc-original')).toHaveText('100.00')

  await page.goto('/tools/tip-calculator')
  await page.getByLabel('Bill amount').fill('100')
  await page.getByRole('button', { name: '20%' }).click()
  await page.getByLabel('People').fill('7')
  await expect(page.getByTestId('tip-total')).toHaveText('120.00')
  await expect(page.getByTestId('tip-share')).toHaveText('17.14 or 17.15')
  await expect(page.getByTestId('tip-split-note')).toContainText('the other 5 pay 17.14')
  await page.getByLabel('People').fill('0')
  await expect(alert(page)).toContainText('1 to 1000')
})

test('text converters: hex, Morse, ROT13, Roman, number words, slug, escape', async ({ page }) => {
  await page.goto('/tools/text-hex-binary')
  await page.getByLabel('Text', { exact: true }).fill('café 😀')
  await expect(page.getByLabel('Result')).toHaveValue('63 61 66 c3 a9 20 f0 9f 98 80')
  await page.getByLabel('Direction').selectOption('decode')
  await page.getByLabel('Hex bytes').fill('ff fe')
  await expect(alert(page)).toContainText('not valid UTF-8')

  await page.goto('/tools/morse-code')
  await page.getByLabel('Text', { exact: true }).fill('SOS 2024')
  await expect(page.getByLabel('Result')).toHaveValue('... --- ... / ..--- ----- ..--- ....-')
  await page.getByLabel('Direction').selectOption('decode')
  await page.getByLabel('Morse code', { exact: true }).fill('.... .. / ..-. .. ...-')
  await expect(page.getByLabel('Result')).toHaveValue('HI FIV')

  await page.goto('/tools/caesar-cipher')
  await page.getByLabel('Text', { exact: true }).fill('Hello, World!')
  await expect(page.getByLabel('Result')).toHaveValue('Uryyb, Jbeyq!')
  await page.getByLabel(/Shift/).fill('3')
  await expect(page.getByLabel('Result')).toHaveValue('Khoor, Zruog!')

  await page.goto('/tools/roman-numerals')
  await page.getByLabel(/A number/).fill('3999')
  await expect(page.getByTestId('roman-result')).toContainText('MMMCMXCIX')
  await page.getByLabel(/A number/).fill('4000')
  await expect(alert(page)).toContainText('1 to 3999')
  await page.getByLabel(/A number/).fill('mcmxciv')
  await expect(page.getByTestId('roman-result')).toContainText('1994')

  await page.goto('/tools/number-to-words')
  await page.getByLabel('Whole number').fill('-1,000,021')
  await expect(page.getByTestId('words-cardinal')).toHaveText('minus one million twenty-one')
  await expect(page.getByTestId('words-ordinal')).toContainText('minus one million twenty-first')

  await page.goto('/tools/slug-generator')
  await page.getByLabel(/Title or text/).fill('Crème Brûlée: 5 Tips & Tricks!\nÇa va?')
  await expect(page.getByLabel('Slug', { exact: true })).toHaveValue(
    'creme-brulee-5-tips-and-tricks\nca-va',
  )

  await page.goto('/tools/string-escape')
  await page.getByLabel('Text', { exact: true }).fill('He said "hi"\n\tdone')
  await expect(page.getByLabel('Result')).toHaveValue('He said \\"hi\\"\\n\\tdone')
  await page.getByLabel('Kind').selectOption('csv')
  await expect(page.getByLabel('Result')).toHaveValue('"He said ""hi""\n\tdone"')
  await page.getByLabel('Kind').selectOption('sql')
  await expect(page.getByRole('note')).toContainText('not a security feature')
})

test('lorem ipsum: same seed gives the same text, another seed differs, bad counts are explained', async ({
  page,
}) => {
  await page.goto('/tools/lorem-ipsum')
  const out = page.getByLabel('Placeholder text')
  await page.getByLabel(/Seed/).fill('42')
  const a = await out.inputValue()
  expect(a.startsWith('Lorem ipsum dolor sit amet, consectetur adipiscing elit')).toBe(true)
  expect(a.split('\n\n')).toHaveLength(3)
  await page.getByLabel(/Seed/).fill('43')
  expect(await out.inputValue()).not.toBe(a)
  await page.getByLabel(/Seed/).fill('42')
  expect(await out.inputValue()).toBe(a)
  await page.getByLabel('Unit').selectOption('words')
  await page.getByLabel(/How many/).fill('5')
  await expect(out).toHaveValue('lorem ipsum dolor sit amet')
  await page.getByLabel(/How many/).fill('999999')
  await expect(alert(page)).toContainText('Choose 1 to 20000')
})

test('new tool pages do not scroll sideways at the current viewport', async ({ page }) => {
  for (const id of [
    'timezone-converter',
    'tip-calculator',
    'compare-pdfs',
    'svg-to-png',
    'qr-generator',
  ]) {
    await page.goto(`/tools/${id}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow, id).toBeLessThanOrEqual(0)
  }
})
