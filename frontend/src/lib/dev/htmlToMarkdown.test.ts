import { marked } from 'marked'
import { DEFAULT_H2M, htmlToMarkdown } from './htmlToMarkdown'
import { FIXTURES } from './htmlToMarkdown.fixtures'
import { MAX_TEXT_CHARS } from './errors'

const squash = (s: string) => s.replace(/\s+/g, '')
const textOf = (html: string) =>
  squash(new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '')

describe('HTML to Markdown fixtures (expected output written by hand from CommonMark rules)', () => {
  it('has at least 60 fixtures', () => {
    expect(FIXTURES.length).toBeGreaterThanOrEqual(60)
  })

  it.each(FIXTURES.map((x) => [x.name, x] as const))('%s', async (_n, fx) => {
    const r = await htmlToMarkdown(fx.html, { ...DEFAULT_H2M, ...fx.opts })
    expect(r.markdown).toBe(fx.md)
  })

  it('round trip: HTML -> Markdown -> marked -> HTML has the same text for every fixture that keeps its content', async () => {
    let checked = 0
    const bad: string[] = []
    for (const fx of FIXTURES) {
      if (fx.noRoundTrip || fx.opts?.gfm === false) continue
      const md = (await htmlToMarkdown(fx.html, { ...DEFAULT_H2M, ...fx.opts })).markdown
      const back = await marked.parse(md, { gfm: true })
      // images carry alt text as an attribute, not text; compare text content only
      const a = textOf(fx.html)
      const b = textOf(back)
      checked++
      if (a !== b) bad.push(`${fx.name}: ${a} != ${b}`)
    }
    console.log(`round trip via marked: ${checked} fixtures compared, ${bad.length} differ`)
    expect(bad).toEqual([])
  })

  it('writes the fixtures for the independent Python oracle when asked', async () => {
    const dir = process.env.OT_H2M_DUMP
    if (!dir) return
    const { mkdirSync, writeFileSync } = await import('node:fs')
    mkdirSync(dir, { recursive: true })
    const rows = []
    for (const fx of FIXTURES) {
      const md = (await htmlToMarkdown(fx.html, { ...DEFAULT_H2M, ...fx.opts })).markdown
      rows.push({
        name: fx.name,
        how: fx.how,
        html: fx.html,
        md,
        noRoundTrip: !!fx.noRoundTrip || fx.opts?.gfm === false,
      })
    }
    writeFileSync(`${dir}/h2m.json`, JSON.stringify(rows))
  })
})

describe('HTML to Markdown warnings and safety', () => {
  it('lists what was removed or is lossy, with counts', async () => {
    const r = await htmlToMarkdown(
      '<script>1</script><style>a{}</style><p>x<sup>2</sup> <u>u</u></p><svg></svg><input type="text"><details><summary>s</summary>b</details><a href="javascript:1">j</a><img src="/a.png">',
    )
    const w = r.warnings.join('\n')
    expect(w).toMatch(/Removed for safety.*1 script.*1 style/)
    expect(w).toMatch(/drawing/)
    expect(w).toMatch(/Superscript/)
    expect(w).toMatch(/Underline/)
    expect(w).toMatch(/collapsible/)
    expect(w).toMatch(/form control/)
    expect(w).toMatch(/unsafe address/)
    expect(w).toMatch(/1 image became Markdown image references/)
    expect(r.markdown).not.toMatch(/javascript:|script/i)
  })

  it('tables: GFM on keeps a header table; a header-less table and a colspan table get warnings; nested table warns', async () => {
    const noHead = await htmlToMarkdown(
      '<table><tr><td>a</td><td>b</td></tr><tr><td>1</td><td>2</td></tr></table>',
    )
    expect(noHead.warnings.join(' ')).toMatch(/first row was used as the header/)
    expect(noHead.markdown).toBe('| a | b |\n| --- | --- |\n| 1 | 2 |\n')
    console.log('table without header row converts to:', JSON.stringify(noHead.markdown))
    const span = await htmlToMarkdown(
      '<table><thead><tr><th colspan="2">h</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>',
    )
    expect(span.warnings.join(' ')).toMatch(/spans? several columns/)
    expect(span.markdown).toBe('| h |  |\n| --- | --- |\n| 1 | 2 |\n')
    console.log('table with colspan converts to:', JSON.stringify(span.markdown))
    const nested = await htmlToMarkdown(
      '<table><thead><tr><th>h</th></tr></thead><tbody><tr><td><table><tr><td>x</td></tr></table></td></tr></tbody></table>',
    )
    expect(nested.warnings.join(' ')).toMatch(/Nested tables found/)
    const para = await htmlToMarkdown(
      '<table><thead><tr><th>h</th></tr></thead><tbody><tr><td><p>a</p><p>b</p></td></tr></tbody></table>',
    )
    expect(para.warnings.join(' ')).toMatch(/squeezed onto one line/)
    console.log('table cell with two paragraphs converts to:', JSON.stringify(para.markdown))
    const off = await htmlToMarkdown('<table><thead><tr><th>a</th></tr></thead></table>', {
      ...DEFAULT_H2M,
      gfm: false,
    })
    expect(off.warnings.join(' ')).toMatch(/GFM\) are switched off/)
  })

  it('never runs scripts or loads anything: the input is parsed inertly and nothing is added to the live page', async () => {
    const before = document.body.innerHTML
    ;(window as unknown as { __pwn?: number }).__pwn = 0
    await htmlToMarkdown(
      '<img src=x onerror="window.__pwn=1"><script>window.__pwn=2</script><svg onload="window.__pwn=3"></svg><p>ok</p>',
    )
    expect((window as unknown as { __pwn: number }).__pwn).toBe(0)
    expect(document.body.innerHTML).toBe(before)
  })

  it('hostile input: huge, deeply nested and malformed HTML either converts or fails with a clear message', async () => {
    await expect(htmlToMarkdown('x'.repeat(MAX_TEXT_CHARS + 1))).rejects.toThrow(/characters/)
    const deep = '<div>'.repeat(2000) + 'x' + '</div>'.repeat(2000)
    const r1 = await htmlToMarkdown(deep).catch((e: Error) => e)
    expect(
      r1 instanceof Error ? /could not be converted/.test(r1.message) : r1.markdown.includes('x'),
    ).toBe(true)
    const lists = '<ul><li>'.repeat(300) + 'leaf' + '</li></ul>'.repeat(300)
    const r2 = await htmlToMarkdown(lists).catch((e: Error) => e)
    expect(
      r2 instanceof Error
        ? /could not be converted/.test(r2.message)
        : r2.markdown.includes('leaf'),
    ).toBe(true)
    const broken = await htmlToMarkdown('<p>a<b>b<i>c</p></b>d</i><table><td>x<')
    expect(broken.markdown).toContain('a')
    const word = await htmlToMarkdown(`<p>${'a'.repeat(100_000)}</p>`)
    expect(word.markdown.length).toBe(100_001)
  })

  it('options: bullet, heading and code style are applied', async () => {
    const r = await htmlToMarkdown('<h1>T</h1><ul><li>a</li></ul>', {
      gfm: true,
      heading: 'setext',
      bullet: '*',
      code: 'fenced',
    })
    expect(r.markdown).toBe('T\n=\n\n* a\n'.replace('T\n=', 'T\n====='.slice(0, 3) ? 'T\n=' : ''))
  })
})
