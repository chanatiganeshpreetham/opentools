import { expect, test, type Page } from '@playwright/test'
import { unzipSync } from 'fflate'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const FX = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'lib', 'data', 'fixtures')
const expected = (n: string) => readFileSync(join(FX, n), 'utf8')

async function download(page: Page, name: RegExp) {
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name }).click(),
  ])
  return readFileSync((await dl.path()) as string)
}

test('xlsx to csv: one sheet equals the independently generated CSV, byte for byte', async ({
  page,
}) => {
  await page.goto('/tools/xlsx-to-csv')
  await page.locator('input[type=file]').setInputFiles(join(FX, 'adversarial.xlsx'))
  await expect(page.getByText('4 sheets')).toBeVisible()
  await expect(page.getByText('Hidden: 1 rows, 2 columns')).toBeVisible()
  await page.getByLabel('Sheet', { exact: true }).selectOption('Data')
  await page.getByLabel('Add a BOM so Excel reads UTF-8').uncheck()
  await page.getByRole('button', { name: 'Convert to CSV' }).click()
  const csv = await download(page, /Download adversarial\.csv/)
  expect(csv.toString('utf8')).toBe(expected('adversarial.Data.csv'))
})

test('xlsx to csv: all sheets give a ZIP with one correct CSV each; BOM is on by default', async ({
  page,
}) => {
  await page.goto('/tools/xlsx-to-csv')
  await page.locator('input[type=file]').setInputFiles(join(FX, 'adversarial.xlsx'))
  await page.getByRole('button', { name: 'Convert to CSV' }).click()
  const zip = unzipSync(new Uint8Array(await download(page, /Download adversarial-csv\.zip/)))
  expect(Object.keys(zip).sort()).toEqual([
    'adversarial-Data.csv',
    'adversarial-Hidden.csv',
    'adversarial-Proto.csv',
    'adversarial-Second sheet.csv',
  ])
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(zip['adversarial-Data.csv'])
  expect(text).toBe('﻿' + expected('adversarial.Data.csv'))
})

test('xlsx to csv: wrong, empty and corrupt files give a clear message and no download', async ({
  page,
}) => {
  await page.goto('/tools/xlsx-to-csv')
  const input = page.locator('input[type=file]')
  await input.setInputFiles({
    name: 'a.xlsx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('a,b\n1,2'),
  })
  await expect(page.getByRole('alert')).toContainText('not an .xlsx')
  await input.setInputFiles({
    name: 'e.xlsx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.alloc(0),
  })
  await expect(page.getByRole('alert')).toContainText('empty')
  await input.setInputFiles(join(FX, 'adversarial.Data.csv'))
  await expect(page.getByText(/Not accepted: adversarial.Data.csv/)).toBeVisible()
})

test('csv to xlsx: values survive exactly and formula-looking text stays text', async ({
  page,
}) => {
  await page.goto('/tools/csv-to-xlsx')
  const csv = 'id,text\r\n007,=SUM(A1)\r\n1234567890123456789,"a, ""b"""\r\n'
  await page.locator('input[type=file]').setInputFiles({
    name: 'in.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv),
  })
  await page.getByRole('button', { name: 'Convert to Excel' }).click()
  const xlsx = new Uint8Array(await download(page, /Download in\.xlsx/))
  const files = unzipSync(xlsx)
  const sheet = new TextDecoder().decode(files['xl/worksheets/sheet1.xml'])
  expect(sheet).not.toContain('<f>')
  const sst = new TextDecoder().decode(files['xl/sharedStrings.xml'])
  for (const v of ['007', '=SUM(A1)', '1234567890123456789', 'a, "b"']) expect(sst).toContain(v)
})

test('csv to xlsx: several files become several sheets; non-UTF-8 input is flagged', async ({
  page,
}) => {
  await page.goto('/tools/csv-to-xlsx')
  await page.locator('input[type=file]').setInputFiles([
    { name: 'one.csv', mimeType: 'text/csv', buffer: Buffer.from('a;b\n1;2') },
    { name: 'two.csv', mimeType: 'text/csv', buffer: Buffer.from([0x63, 0x61, 0x66, 0xe9]) },
  ])
  await page.getByRole('button', { name: 'Convert to Excel' }).click()
  await expect(page.getByText(/two\.csv: The file is not valid UTF-8/)).toBeVisible()
  await expect(page.getByText(/delimiter detected as ";"/)).toBeVisible()
  const files = unzipSync(new Uint8Array(await download(page, /Download combined\.xlsx/)))
  expect(Object.keys(files).filter((n) => n.startsWith('xl/worksheets/sheet')).length).toBe(2)
  expect(new TextDecoder().decode(files['xl/sharedStrings.xml'])).toContain('café')
})

test('remove duplicates: key columns, options and the report, checked on the downloaded CSV', async ({
  page,
}) => {
  await page.goto('/tools/remove-duplicates')
  const csv = 'email,name\r\nA@x.com,Ann\r\na@x.com ,Anna\r\nb@x.com,Bob\r\nA@x.com,Ann\r\n'
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'people.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await expect(page.getByText('5 rows')).toBeVisible()
  await page.getByLabel('email (column 1)').check()
  await page.getByLabel('Ignore upper/lower case').check()
  await page.getByLabel('Ignore spaces at the start and end').check()
  await page.getByRole('button', { name: 'Remove duplicates' }).click()
  await expect(page.getByText('Removed input rows: 3, 5.')).toBeVisible()
  const out = (await download(page, /Download people-deduplicated\.csv/)).toString('utf8')
  expect(out).toBe('email,name\r\nA@x.com,Ann\r\nb@x.com,Bob')
})

test('remove duplicates: exact comparison by default; unreadable file gives a message', async ({
  page,
}) => {
  await page.goto('/tools/remove-duplicates')
  const input = page.locator('input[type=file]')
  await input.setInputFiles({
    name: 'a.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('v\n007\n7\n007\n'),
  })
  await page.getByLabel('The first row is a header').uncheck()
  await page.getByRole('button', { name: 'Remove duplicates' }).click()
  const out = (await download(page, /Download a-deduplicated\.csv/)).toString('utf8')
  expect(out).toBe('v\r\n007\r\n7')
  await page.getByRole('button', { name: 'Process another file' }).click()
  await input.setInputFiles({
    name: 'bad.xlsx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('not a zip'),
  })
  await expect(page.getByRole('alert')).toContainText('not an .xlsx')
})
