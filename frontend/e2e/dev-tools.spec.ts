import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const open = (page: Page, id: string) => page.goto(`/tools/${id}`)
const exact = (page: Page, label: string) => page.getByLabel(label, { exact: true })

async function downloaded(page: Page, name: string | RegExp): Promise<Buffer> {
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name }).click(),
  ])
  return readFile((await dl.path()) as string)
}

test('json: valid input is formatted, minified and sorted; invalid input shows a location', async ({
  page,
}) => {
  await open(page, 'json-formatter')
  await exact(page, 'JSON').fill('{"b":1,"a":{"d":[1,2],"c":null}}')
  await expect(page.getByText('Valid JSON.', { exact: true })).toBeVisible()
  await expect(exact(page, 'Result')).toHaveValue(
    '{\n  "b": 1,\n  "a": {\n    "d": [\n      1,\n      2\n    ],\n    "c": null\n  }\n}',
  )
  await page.getByLabel('Sort keys A–Z').check()
  await page.getByLabel('Format', { exact: true }).selectOption({ label: 'Minified' })
  await expect(exact(page, 'Result')).toHaveValue('{"a":{"c":null,"d":[1,2]},"b":1}')

  await exact(page, 'JSON').fill('{\n  "a": 1,\n  "b": ,\n}')
  await expect(page.getByRole('alert').filter({ hasText: 'Invalid JSON' })).toBeVisible()
  await expect(page.getByText('Valid JSON.', { exact: true })).toHaveCount(0)
  await expect(exact(page, 'Result')).toHaveCount(0)
})

test('json: precision warning, Unicode kept, file loading, and download content', async ({
  page,
}) => {
  await open(page, 'json-formatter')
  await page.locator('input[type=file]').setInputFiles({
    name: 'big.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"id":12345678901234567890,"名前":"日本語 😀"}'),
  })
  await expect(page.getByText(/cannot be represented exactly/)).toBeVisible()
  await page.getByLabel('Format', { exact: true }).selectOption({ label: 'Minified' })
  await expect(exact(page, 'Result')).toHaveValue('{"id":12345678901234567000,"名前":"日本語 😀"}')
  const file = await downloaded(page, 'Download formatted.json')
  expect(file.toString('utf8')).toBe('{"id":12345678901234567000,"名前":"日本語 😀"}')
})

test('json to csv: flattens, quotes, warns, and downloads the same text', async ({ page }) => {
  await open(page, 'json-to-csv')
  await exact(page, 'JSON (an array of objects)').fill(
    '[{"name":"Ann, Jr.","addr":{"city":"Oslo"},"tags":["a","b"],"note":null},{"name":"Bo \\"B\\"","addr":{"city":"Rome"}}]',
  )
  await expect(page.getByText('Converted 2 rows and 4 columns.')).toBeVisible()
  const expected =
    'name,addr.city,tags,note\r\n"Ann, Jr.",Oslo,"[""a"",""b""]",\r\n"Bo ""B""",Rome,,'
  // A textarea normalises line breaks to LF; the downloaded file keeps CRLF.
  await expect(exact(page, 'CSV')).toHaveValue(expected.replaceAll('\r\n', '\n'))
  await expect(page.getByText(/array value/)).toBeVisible()
  await expect(page.getByText(/null value/)).toBeVisible()
  expect((await downloaded(page, 'Download data.csv')).toString('utf8')).toBe(expected)
  await exact(page, 'JSON (an array of objects)').fill('42')
  await expect(page.getByRole('alert').filter({ hasText: 'needs an array' })).toBeVisible()
})

test('csv to json: quoted newlines, delimiter detection, type detection', async ({ page }) => {
  await open(page, 'csv-to-json')
  await exact(page, 'CSV').fill('id;name;note\n1;Ann;"line1\nline2"\n007;Bob;"say ""hi"""')
  await expect(page.getByText('Converted 2 rows.')).toBeVisible()
  const text = await exact(page, 'JSON').inputValue()
  expect(JSON.parse(text)).toEqual([
    { id: '1', name: 'Ann', note: 'line1\nline2' },
    { id: '007', name: 'Bob', note: 'say "hi"' },
  ])
  await page.getByLabel('Detect numbers, true/false and null').check()
  const typed = JSON.parse(await exact(page, 'JSON').inputValue())
  expect(typed[0].id).toBe(1)
  expect(typed[1].id).toBe('007')
  await exact(page, 'CSV').fill('a,b\n1,"oops')
  await expect(page.getByRole('alert').filter({ hasText: 'never closed' })).toBeVisible()
})

test('base64: encode Unicode, decode, binary download, and errors', async ({ page }) => {
  await open(page, 'base64')
  await exact(page, 'Text').fill('日本語 😀')
  await expect(exact(page, 'Base64')).toHaveValue('5pel5pys6KqeIPCfmIA=')
  await page.getByLabel('Include = padding').uncheck()
  await expect(exact(page, 'Base64')).toHaveValue('5pel5pys6KqeIPCfmIA')

  await page.getByLabel('Direction').selectOption('decode')
  await exact(page, 'Base64').fill('5pel5pys6KqeIPCfmIA')
  await expect(exact(page, 'Text')).toHaveValue('日本語 😀')
  await expect(page.getByText(/Padding/)).toBeVisible()

  await exact(page, 'Base64').fill('abc$')
  await expect(
    page.getByRole('alert').filter({ hasText: 'not a valid Base64 character' }),
  ).toBeVisible()

  await exact(page, 'Base64').fill('/+8=')
  await expect(page.getByText(/probably binary/)).toBeVisible()
  const bin = await downloaded(page, 'Download decoded.bin')
  expect([...bin]).toEqual([0xff, 0xef])
})

test('url: component, whole-URL and form modes; malformed input is reported', async ({ page }) => {
  await open(page, 'url-encode')
  await exact(page, 'Text or URL').fill('a b&c=é/😀')
  await expect(exact(page, 'Result')).toHaveValue('a%20b%26c%3D%C3%A9%2F%F0%9F%98%80')
  await page.getByLabel('Type').selectOption('form')
  await expect(exact(page, 'Result')).toHaveValue('a+b%26c%3D%C3%A9%2F%F0%9F%98%80')
  await page.getByLabel('Direction').selectOption('decode')
  await exact(page, 'Encoded text').fill('a+b%26c%3D%C3%A9')
  await expect(exact(page, 'Result')).toHaveValue('a b&c=é')
  await exact(page, 'Encoded text').fill('%E0%A4%A')
  await expect(
    page.getByRole('alert').filter({ hasText: 'Invalid percent-encoding' }),
  ).toBeVisible()
})

test('uuid: generates the requested number of valid unique v4/v7 values; rejects bad counts', async ({
  page,
}) => {
  await open(page, 'uuid-generator')
  await exact(page, 'How many (1–1000)').fill('25')
  await page.getByRole('button', { name: 'Generate' }).click()
  const v4 = (await exact(page, 'UUIDs').inputValue()).split('\n')
  expect(v4).toHaveLength(25)
  expect(new Set(v4).size).toBe(25)
  for (const u of v4)
    expect(u).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)

  await page.getByLabel('Version').selectOption('7')
  await page.getByLabel('Uppercase').check()
  await page.getByLabel('Hyphens').uncheck()
  await page.getByRole('button', { name: 'Generate' }).click()
  for (const u of (await exact(page, 'UUIDs').inputValue()).split('\n'))
    expect(u).toMatch(/^[0-9A-F]{12}7[0-9A-F]{3}[89AB][0-9A-F]{15}$/)

  await exact(page, 'How many (1–1000)').fill('0')
  await page.getByRole('button', { name: 'Generate' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Choose a count' })).toBeVisible()
})

test('hash: known SHA vectors for text and for a file', async ({ page }) => {
  await open(page, 'hash-generator')
  await exact(page, 'Text to hash').fill('abc')
  await expect(page.getByTestId('hash-SHA-256')).toHaveText(
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  )
  await expect(page.getByTestId('hash-SHA-1')).toHaveText(
    'a9993e364706816aba3e25717850c26c9cd0d89d',
  )
  await page.getByLabel('Uppercase hex').check()
  await expect(page.getByTestId('hash-SHA-256')).toHaveText(/^BA7816BF/)
  await page.locator('input[type=file]').setInputFiles({
    name: 'empty.bin',
    mimeType: 'application/octet-stream',
    buffer: Buffer.alloc(0),
  })
  await expect(page.getByTestId('hash-SHA-256')).toHaveText(
    'E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855',
  )
})

test('diff: shows added/removed lines with text markers, collapses unchanged lines, exports unified diff', async ({
  page,
}) => {
  await open(page, 'text-diff')
  const many = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`)
  await exact(page, 'Original text').fill(many.join('\n'))
  const changed = many.slice()
  changed[14] = 'CHANGED'
  await exact(page, 'Changed text').fill(changed.join('\n'))
  await expect(page.getByText('1 line added, 1 removed, 29 unchanged.')).toBeVisible()
  await expect(page.locator('[data-diff=add]')).toHaveText(/CHANGED/)
  await expect(page.locator('[data-diff=del]')).toHaveText(/line 15/)
  await expect(page.getByText(/unchanged lines …/).first()).toBeVisible()
  const diff = (await exact(page, 'Unified diff').inputValue()).split('\n')
  expect(diff).toContain('-line 15')
  expect(diff).toContain('+CHANGED')
  expect(diff[2]).toBe('@@ -12,7 +12,7 @@')
  await page.getByLabel('Show every unchanged line').check()
  await expect(page.locator('[data-diff]')).toHaveCount(31)

  await exact(page, 'Changed text').fill(many.join('\r\n'))
  await expect(page.getByText('No differences.')).toBeVisible()
  await page.getByLabel('Ignore upper/lower case').check()
  await exact(page, 'Changed text').fill(many.join('\n').toUpperCase())
  await expect(page.getByText('No differences.')).toBeVisible()
})

/** Playwright's fill() takes about 12 s for a 2,500-line textarea (measured; the app itself needs 59 ms), so large
 * inputs are set natively and an input event is dispatched, exactly what a paste does. */
async function pasteLarge(page: Page, label: string, text: string) {
  await exact(page, label).evaluate((el, v) => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
    set?.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, text)
}

test('diff: refuses wildly different huge inputs with a message, without freezing the page', async ({
  page,
}) => {
  await open(page, 'text-diff')
  await pasteLarge(
    page,
    'Original text',
    Array.from({ length: 2500 }, (_, i) => `a${i}`).join('\n'),
  )
  const t0 = Date.now()
  await pasteLarge(page, 'Changed text', Array.from({ length: 2500 }, (_, i) => `b${i}`).join('\n'))
  await expect(page.getByRole('alert').filter({ hasText: 'more than 2000 lines' })).toBeVisible()
  expect(Date.now() - t0).toBeLessThan(3000)
})

test('diff: a large valid diff (20,000 lines, 500 changed) renders quickly with correct counts', async ({
  page,
}) => {
  await open(page, 'text-diff')
  const a = Array.from({ length: 20000 }, (_, i) => `line ${i}`)
  const b = a.slice()
  for (let k = 0; k < 500; k++) b[k * 40] = `changed ${k}`
  await pasteLarge(page, 'Original text', a.join('\n'))
  const t0 = Date.now()
  await pasteLarge(page, 'Changed text', b.join('\n'))
  await expect(page.getByText(/500 lines added, 500 removed, 19500 unchanged/)).toBeVisible()
  expect(Date.now() - t0).toBeLessThan(5000)
})

test('developer tools make no upload requests', async ({ page }) => {
  const calls: string[] = []
  page.on('request', (r) => {
    if (r.method() !== 'GET') calls.push(r.url())
  })
  await open(page, 'json-formatter')
  await exact(page, 'JSON').fill('{"a":1}')
  await expect(page.getByText('Valid JSON.', { exact: true })).toBeVisible()
  await open(page, 'hash-generator')
  await exact(page, 'Text to hash').fill('x')
  await expect(page.getByTestId('hash-SHA-256')).toBeVisible()
  expect(calls).toEqual([])
})

test('developer tool pages are keyboard reachable: textarea gets focus by label', async ({
  page,
}) => {
  await open(page, 'base64')
  await page.getByLabel('Text', { exact: true }).focus()
  await expect(page.getByLabel('Text', { exact: true })).toBeFocused()
})
