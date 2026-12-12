import { expect, test, type Page } from '@playwright/test'
import { unzipSync } from 'fflate'
import { readFileSync } from 'node:fs'

async function download(page: Page, name: RegExp) {
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name }).click(),
  ])
  return readFileSync((await dl.path()) as string)
}
const csv = (name: string, text: string) => ({
  name,
  mimeType: 'text/csv',
  buffer: Buffer.from(text),
})
const text = (b: Buffer) => b.toString('utf8').replace(/^\ufeff/, '')

test('merge: header mismatch needs confirmation, then output is exactly the stacked rows', async ({
  page,
}) => {
  await page.goto('/tools/merge-spreadsheets')
  await page
    .locator('input[type=file]')
    .setInputFiles([
      csv('a.csv', 'id,name\r\n1,Ann\r\n'),
      csv('b.csv', 'name,city\r\nBob,Oslo\r\n'),
    ])
  await expect(page.getByText('Output columns: id, name, city')).toBeVisible()
  await expect(page.getByText('"a.csv" has no column "city"')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Merge files' })).toBeDisabled()
  await page.getByLabel('I have checked this mapping').check()
  await page.getByRole('button', { name: 'Merge files' }).click()
  const out = await download(page, /Download a-merged\.csv/)
  expect(text(out)).toBe('id,name,city\r\n1,Ann,\r\n,Bob,Oslo')
})

test('split by column value: ZIP parts keep the header and every row', async ({ page }) => {
  await page.goto('/tools/split-spreadsheet')
  await page
    .locator('input[type=file]')
    .setInputFiles(csv('s.csv', 'team,n\r\nred,1\r\nblue,2\r\nred,3\r\n'))
  await page.getByLabel('Split by').selectOption('column')
  await expect(page.getByText('2 files will be made')).toBeVisible()
  await page.getByRole('button', { name: 'Split file' }).click()
  const zip = unzipSync(new Uint8Array(await download(page, /Download s-split\.zip/)))
  expect(Object.keys(zip).sort()).toEqual(['blue.csv', 'red.csv'])
  expect(text(Buffer.from(zip['red.csv']!))).toBe('team,n\r\nred,1\r\nred,3')
})

test('clean: shows the change count and writes the cleaned CSV', async ({ page }) => {
  await page.goto('/tools/clean-spreadsheet')
  await page
    .locator('input[type=file]')
    .setInputFiles(csv('c.csv', 'Name,Note\r\n  Ann  Lee ,x\r\n,\r\n'))
  await page.getByLabel('Trim spaces at the start and end of each cell').check()
  await page.getByLabel('Collapse repeated spaces into one').check()
  await page.getByLabel('Remove empty rows').check()
  await expect(page.getByRole('status').filter({ hasText: 'cells changed' })).toContainText(
    '1 cells changed, 1 rows',
  )
  await page.getByRole('button', { name: 'Create cleaned file' }).click()
  expect(text(await download(page, /Download c-clean\.csv/))).toBe('Name,Note\r\nAnn Lee,x')
})

test('sort and filter: numeric sort, blanks last, filter condition', async ({ page }) => {
  await page.goto('/tools/sort-filter-spreadsheet')
  await page
    .locator('input[type=file]')
    .setInputFiles(csv('n.csv', 'k,v\r\na,10\r\nb,9\r\nc,\r\nd,x\r\n'))
  await page.getByLabel('Sort by').selectOption({ label: 'v' })
  await page.getByLabel('Treat values as').selectOption('number')
  await page.getByLabel('Condition').selectOption('notempty')
  await page.getByLabel('Column to filter').selectOption({ label: 'v' })
  await page.getByRole('button', { name: 'Create file' }).click()
  expect(text(await download(page, /Download n-sorted\.csv/))).toBe('k,v\r\nb,9\r\na,10\r\nd,x')
})

test('compare: reports changes and refuses duplicate keys', async ({ page }) => {
  await page.goto('/tools/compare-spreadsheets')
  const inputs = page.locator('input[type=file]')
  await inputs.first().setInputFiles(csv('a.csv', 'id,qty\r\n1,5\r\n2,6\r\n'))
  await expect(page.getByText('Original: a.csv')).toBeVisible()
  await inputs.first().setInputFiles(csv('b.csv', 'id,qty\r\n1,5\r\n2,9\r\n3,1\r\n'))
  await expect(page.getByRole('status').filter({ hasText: 'rows added' })).toContainText(
    '1 rows added, 0 rows removed, 1 cells changed, 1 rows identical.',
  )
  await page.getByRole('button', { name: 'Create difference report' }).click()
  expect(text(await download(page, /Download b-comparison\.csv/))).toBe(
    'Type,Key,Column,Before,After\r\nadded,3,,,3 | 1\r\nchanged,2,qty,6,9',
  )
  await page.getByRole('button', { name: 'Process another file' }).click()
  await inputs.first().setInputFiles(csv('d.csv', 'id\r\n1\r\n1\r\n'))
  await expect(page.getByText('Original: d.csv')).toBeVisible()
  await inputs.first().setInputFiles(csv('e.csv', 'id\r\n1\r\n'))
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText(
    'appears more than once',
  )
})

test('merge: a corrupt xlsx gives a message, not a crash', async ({ page }) => {
  await page.goto('/tools/merge-spreadsheets')
  await page.locator('input[type=file]').setInputFiles({
    name: 'bad.xlsx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('nope'),
  })
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText('not an .xlsx')
})
