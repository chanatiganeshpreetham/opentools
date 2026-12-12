import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const open = (page: Page, id: string) => page.goto(`/tools/${id}`)
const exact = (page: Page, label: string) => page.getByLabel(label, { exact: true })

test('case converter: styles, Unicode special cases and a download that equals the screen', async ({
  page,
}) => {
  await open(page, 'text-case-converter')
  await exact(page, 'Text').fill('straße and HTTPServer')
  await exact(page, 'Convert to').selectOption({ label: 'UPPER CASE' })
  await expect(exact(page, 'Result')).toHaveValue('STRASSE AND HTTPSERVER')
  await exact(page, 'Convert to').selectOption({ label: 'snake_case' })
  await expect(exact(page, 'Result')).toHaveValue(
    'stra_e_and_http_server'.replace('stra_e', 'straße'),
  )
  await exact(page, 'Convert to').selectOption({ label: 'UPPER CASE' })
  await exact(page, 'Text').fill('istanbul 😀')
  await exact(page, 'Language (optional)').fill('tr')
  await expect(exact(page, 'Result')).toHaveValue('İSTANBUL 😀')
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download converted.txt' }).click(),
  ])
  expect((await readFile((await dl.path()) as string)).toString('utf8')).toBe('İSTANBUL 😀')
})

test('word counter: counts words, emoji as one character, and shows empty state as zeros', async ({
  page,
}) => {
  await open(page, 'word-counter')
  const stat = (name: string) =>
    page.getByRole('status', { name: 'Statistics' }).locator('div', { hasText: name }).first()
  await expect(stat('Words')).toContainText('0')
  await exact(page, 'Text').fill('Hello brave new world 👨‍👩‍👧‍👦\n\nSecond paragraph.')
  await expect(stat('Words')).toContainText('6')
  await expect(stat('Paragraphs')).toContainText('2')
})

test('line tools: sort numerically, dedupe with a count, and join', async ({ page }) => {
  await open(page, 'line-tools')
  await exact(page, 'Text (one item per line)').fill('10\n9\n2\nb\n-5')
  await exact(page, 'Sort by').selectOption({ label: 'Number at line start' })
  await expect(exact(page, 'Result')).toHaveValue('-5\n2\n9\n10\nb')
  await exact(page, 'Text (one item per line)').fill('a\nB\nb\na\n')
  await exact(page, 'Action').selectOption({ label: 'Remove duplicate lines' })
  await expect(page.getByText('1 duplicate line removed; 3 kept.')).toBeVisible()
  await page.getByLabel('Ignore upper/lower case').check()
  await expect(exact(page, 'Result')).toHaveValue('a\nB')
  await exact(page, 'Action').selectOption({ label: 'Join lines into one' })
  await exact(page, 'Delimiter').fill('|')
  await expect(exact(page, 'Result')).toHaveValue('a|B|b|a')
})

test('find and replace: literal and regex modes with groups', async ({ page }) => {
  await open(page, 'find-replace')
  await exact(page, 'Text').fill('Cat cat concat $1')
  await exact(page, 'Find').fill('cat')
  await exact(page, 'Replace with').fill('dog')
  await expect(exact(page, 'Result')).toHaveValue('dog dog condog $1')
  await expect(page.getByText('3 matches replaced.')).toBeVisible()
  await page.getByLabel('Whole words only').check()
  await expect(exact(page, 'Result')).toHaveValue('dog dog concat $1')
  await page.getByLabel('Whole words only').uncheck()
  await page.getByLabel('Use regular expression').check()
  await exact(page, 'Text').fill('ann@x bob@y')
  await exact(page, 'Find').fill(String.raw`(\w+)@(\w+)`)
  await exact(page, 'Replace with').fill('$2/$1')
  await expect(exact(page, 'Result')).toHaveValue('x/ann y/bob')
  await exact(page, 'Find').fill('(')
  await expect(page.getByRole('alert').filter({ hasText: /Invalid|parenthes/i })).toBeVisible()
})

test('regex tester: highlights, groups table, and flags', async ({ page }) => {
  await open(page, 'regex-tester')
  await exact(page, 'Regular expression').fill(String.raw`(?<k>[a-z]+)=(\d+)`)
  await exact(page, 'Test text').fill('a=1, bb=22 CC=3')
  await expect(page.getByRole('status').filter({ hasText: '2 matches' })).toBeVisible()
  await expect(page.locator('mark')).toHaveText(['a=1', 'bb=22'])
  await expect(page.getByRole('cell', { name: '$1=bb $2=22 k=bb' })).toBeVisible()
  await page.getByLabel('Ignore case (i)').check()
  await expect(page.getByRole('status').filter({ hasText: '3 matches' })).toBeVisible()
})

test('regex tester: a catastrophic pattern times out with a message and the page stays usable', async ({
  page,
}) => {
  await open(page, 'regex-tester')
  await exact(page, 'Test text').fill('a'.repeat(60) + '!')
  const started = Date.now()
  await exact(page, 'Regular expression').fill('(a+)+$')
  await expect(page.getByRole('alert').filter({ hasText: /Stopped after 2 seconds/ })).toBeVisible({
    timeout: 8000,
  })
  expect(Date.now() - started).toBeLessThan(8000)
  // The page still responds, and a sane pattern works afterwards.
  await exact(page, 'Regular expression').fill('a{3}')
  await expect(page.getByRole('status').filter({ hasText: /20 matches/ })).toBeVisible()
})

test('text tools make no upload requests', async ({ page }) => {
  const posts: string[] = []
  page.on('request', (r) => {
    if (r.method() !== 'GET') posts.push(r.url())
  })
  for (const id of ['text-case-converter', 'line-tools', 'find-replace', 'regex-tester']) {
    await open(page, id)
    const first = page.locator('textarea').first()
    await first.fill('some secret text')
  }
  expect(posts).toEqual([])
})
