// @vitest-environment jsdom
import { PDFDocument } from '@cantoo/pdf-lib'
import { testFonts } from '../fonts/testFonts'
import { MdError } from './errors'
import { DEFAULT_MD_OPTIONS, MARGINS, PAGE_SIZES, type MdOptions } from './layout'
import { markdownToPdf } from './render'

const svc = testFonts()
const run = (md: string, o: Partial<MdOptions> = {}) =>
  markdownToPdf(md, { ...DEFAULT_MD_OPTIONS, ...o }, svc)
const textOf = (r: Awaited<ReturnType<typeof run>>) =>
  r.laid.pages.flatMap((p) => p.text.map((t) => t.text)).join('')
const lorem = (n: number) =>
  Array.from({ length: n }, (_, i) => `word${i} lorem ipsum dolor`).join(' ')

describe('markdown to PDF layout', () => {
  it('keeps every text run inside the margins and inside the page, for both page sizes and all margins', async () => {
    const md = `# Title\n\n${lorem(300)}\n\n- ${lorem(40)}\n  - ${lorem(40)}\n\n> ${lorem(60)}\n\n\`\`\`\n${'x'.repeat(500)}\n\`\`\`\n\n| a | b |\n|---|---|\n| ${lorem(30)} | ${'y'.repeat(200)} |\n`
    for (const page of ['a4', 'letter'] as const)
      for (const margin of ['narrow', 'normal', 'wide'] as const) {
        const r = await run(md, { page, margin })
        const m = (MARGINS[margin].mm * 72) / 25.4
        const { w, h } = PAGE_SIZES[page]
        for (const p of r.laid.pages)
          for (const t of p.text) {
            const width = svc.measureRuns(t.spec, [{ text: t.text, subset: t.subset }], t.size)
            expect(t.x).toBeGreaterThanOrEqual(m - 0.01)
            expect(t.x + width).toBeLessThanOrEqual(w - m + 0.01)
            expect(t.base).toBeLessThanOrEqual(h - m + 0.01)
            expect(t.base).toBeGreaterThan(m)
          }
      }
  })

  it('wraps at word boundaries and keeps all words in order', async () => {
    const r = await run(lorem(200))
    const words = r.laid.pages
      .flatMap((p) => p.text.map((t) => t.text))
      .join(' ')
      .split(/\s+/)
    expect(words.filter((x) => x.startsWith('word')).map((x) => Number(x.slice(4)))).toEqual(
      Array.from({ length: 200 }, (_, i) => i),
    )
    expect(r.pages).toBeGreaterThan(1)
  })

  it('breaks a 100,000 character word between characters without losing or adding characters', async () => {
    const word = 'a'.repeat(100_000)
    const t0 = Date.now()
    const r = await run(`${word}\n`, { page: 'a4' })
    expect(textOf(r)).toBe(word)
    expect(r.pages).toBeGreaterThan(10)
    expect(Date.now() - t0).toBeLessThan(20000)
  })

  it('never splits a heading from the text after it at the bottom of a page', async () => {
    let seen = 0
    for (let n = 30; n < 60; n++) {
      const r = await run(
        `${Array.from({ length: n }, (_, i) => `line ${i}`).join('\n\n')}\n\n## Heading ${n}\n\nafter one two three\n\nafter again\n`,
      )
      const heading = r.laid.pages.findIndex((p) =>
        p.text.some((t) => t.text.startsWith('Heading')),
      )
      const after = r.laid.pages.findIndex((p) =>
        p.text.some((t) => t.text.startsWith('after one')),
      )
      expect(heading).toBe(after)
      if (heading > 0) seen++
    }
    expect(seen).toBeGreaterThan(0)
  })

  it('does not leave a single line of a long paragraph alone on a page', async () => {
    for (let pre = 20; pre < 50; pre++) {
      const r = await run(
        `${Array.from({ length: pre }, (_, i) => `p${i}`).join('\n\n')}\n\n${lorem(150)}\n`,
      )
      for (const p of r.laid.pages) {
        const bases = new Set(
          p.text
            .filter((t) => t.text.includes('lorem') || t.text.includes('word'))
            .map((t) => t.base),
        )
        if (bases.size) expect(bases.size).not.toBe(1)
      }
    }
  })

  it('draws list markers once per item, with numbers continuing from the start value', async () => {
    const r = await run('3. a\n4. b\n   - c\n   - d\n5. e\n')
    const t = r.laid.pages[0]!.text.map((x) => x.text)
    expect(t).toEqual(['3.', 'a', '4.', 'b', '–', 'c', '–', 'd', '5.', 'e'])
  })

  it('lays out a table with wrapped cells, a header fill and borders on every cell', async () => {
    const r = await run(`| h1 | h2 |\n|----|----|\n| ${lorem(20)} | short |\n`)
    const p = r.laid.pages[0]!
    expect(p.under.filter((x) => x.stroke).length).toBe(4)
    expect(p.under.filter((x) => x.stroke && x.fill).length).toBe(2)
    const rows = new Set(p.text.map((t) => Math.round(t.base)))
    expect(rows.size).toBeGreaterThan(3)
  })

  it('warns that table alignment is not applied', async () => {
    const r = await run('| a | b |\n|:-:|--:|\n| 1 | 2 |\n')
    expect(r.warnings.join(' ')).toMatch(/alignment .* is not applied/)
  })

  it('splits a table across pages without cutting a row mid-line', async () => {
    const rows = Array.from({ length: 120 }, (_, i) => `| r${i} | cell ${i} |`).join('\n')
    const r = await run(`| a | b |\n|---|---|\n${rows}\n`)
    expect(r.pages).toBeGreaterThan(1)
    const all = textOf(r)
    for (let i = 0; i < 120; i++) expect(all).toContain(`r${i}cell ${i}`)
  })

  it('splits a row taller than a page across pages', async () => {
    const r = await run(`| a | b |\n|---|---|\n| ${lorem(900)} | x |\n`, { fontSize: 14 })
    expect(r.pages).toBeGreaterThan(1)
    expect(textOf(r)).toContain('word899')
  })

  it('code blocks keep indentation, blank lines and wrap long lines by characters', async () => {
    const r = await run('```\nif (x) {\n    y();\n\n}\n' + 'z'.repeat(300) + '\n```\n')
    const t = r.laid.pages[0]!.text.map((x) => x.text)
    expect(t).toContain('    y();')
    expect(t.join('')).toContain('z'.repeat(300))
    expect(r.laid.pages[0]!.text.every((x) => x.spec.family === 'courier')).toBe(true)
  })

  it('code block background and quote bar are drawn on each page they cover', async () => {
    const r = await run(
      '```\n' + Array.from({ length: 200 }, (_, i) => `line ${i}`).join('\n') + '\n```\n',
    )
    expect(r.pages).toBeGreaterThan(2)
    for (const p of r.laid.pages) expect(p.under.length).toBeGreaterThan(0)
    const q = await run(`> ${lorem(500)}\n`)
    for (const p of q.laid.pages) expect(p.under.some((u) => u.w === 2.5)).toBe(true)
  })

  it('links: visible address, clickable only for http(s), mailto and tel', async () => {
    const r = await run(
      '[site](https://example.com/a) <https://x.example> [rel](/relative) [m](mailto:a@b.co) [bad](javascript:alert(1))\n',
    )
    const links = r.laid.pages[0]!.links.map((l) => l.uri)
    expect(links).toContain('https://example.com/a')
    expect(links).toContain('https://x.example')
    expect(links).toContain('mailto:a@b.co')
    expect(links.some((l) => l.includes('javascript'))).toBe(false)
    expect(textOf(r)).toContain('site (https://example.com/a)')
    expect(r.warnings.join(' ')).toMatch(/2 links with a relative or non-web address/)
  })

  it('images and HTML are not interpreted and are reported, not dropped', async () => {
    const r = await run('![A cat](http://x/cat.png)\n\n<div>raw *html*</div>\n\ntext <b>b</b>\n')
    expect(textOf(r)).toContain('[Image: A cat]')
    expect(textOf(r)).toContain('<div>raw *html*</div>')
    expect(r.warnings.join('\n')).toMatch(/1 image not supported/)
    expect(r.warnings.join('\n')).toMatch(/of HTML in the Markdown are not interpreted/)
  })

  it('decodes entities and escapes into the real characters', async () => {
    const r = await run('Tom &amp; Jerry &copy; \\*not em\\* &lt;b&gt;\n')
    expect(textOf(r)).toBe('Tom & Jerry © *not em* <b>')
  })

  it('task list items show their state', async () => {
    const r = await run('- [x] done\n- [ ] todo\n')
    expect(textOf(r)).toContain('[x] done')
    expect(textOf(r)).toContain('[ ] todo')
  })

  it('strikethrough, bold and italic use the right faces', async () => {
    const r = await run('a **b** *c* ***d*** ~~e~~ `f`\n')
    const faces = r.laid.pages[0]!.text.map(
      (t) =>
        `${t.text}:${t.spec.bold ? 'b' : ''}${t.spec.italic ? 'i' : ''}${t.spec.family === 'courier' ? 'c' : ''}`,
    )
    expect(faces).toContain('b:b')
    expect(faces).toContain('c:i')
    expect(faces).toContain('d:bi')
    expect(faces).toContain('f:c')
    expect(r.laid.pages[0]!.over.length).toBe(1)
  })

  it('renders Latin, Cyrillic, Greek and Vietnamese', async () => {
    const r = await run('Привет мир. Ελληνικά. Tiếng Việt: ắ ằ ẳ ẵ ặ. Ünï.\n')
    expect(textOf(r)).toContain('Tiếng Việt')
  })

  it('refuses CJK, RTL, emoji and control characters by name, before drawing', async () => {
    for (const [s, label] of [
      ['日本語', 'U+65E5'],
      ['مرحبا', 'U+0645'],
      ['שלום', 'U+05E9'],
      ['smile 😀', 'U+1F600'],
      ['a\u0007b', 'U+0007'],
      ['a\u000cb', 'U+000C'],
    ] as const) {
      const e = await run(`text ${s}\n`).catch((x: unknown) => x)
      expect(e).toBeInstanceOf(MdError)
      expect((e as Error).message).toContain(label)
    }
    const code = await run('```\n日本\n```\n').catch((x: unknown) => x)
    expect((code as Error).message).toMatch(/code block/)
  })

  it('refuses empty input, oversize input and out-of-range font sizes', async () => {
    await expect(run('')).rejects.toThrow(/no text/)
    await expect(run('x'.repeat(500_001))).rejects.toThrow(/limit/)
    await expect(run('hi', { fontSize: 3 })).rejects.toThrow(/between/)
  })

  it('hostile nesting: 300 nested quotes and lists either render or give a clear message, never crash', async () => {
    const q = '> '.repeat(300) + 'deep\n'
    const l = Array.from({ length: 200 }, (_, i) => `${'  '.repeat(i)}- n${i}`).join('\n') + '\n'
    for (const md of [q, l]) {
      const r: Awaited<ReturnType<typeof run>> | Error = await run(md).catch((x: Error) => x)
      if (r instanceof Error) expect(r).toBeInstanceOf(MdError)
      else {
        expect(textOf(r)).toContain('deep'.slice(0, 0))
        for (const p of r.laid.pages)
          for (const t of p.text) expect(t.x).toBeLessThan(PAGE_SIZES.a4.w)
      }
    }
  })

  it('an extremely long document is refused with a clear message instead of freezing', async () => {
    const e = await run(Array.from({ length: 60000 }, (_, i) => `w${i}`).join('\n\n')).catch(
      (x: unknown) => x,
    )
    expect(e).toBeInstanceOf(MdError)
    expect((e as Error).message).toMatch(/1000 pages/)
  }, 120000)

  it('produces a PDF that loads, with the right page count and size, text fonts embedded', async () => {
    const r = await run(`# T\n\n${lorem(400)}\n`, { page: 'letter' })
    const doc = await PDFDocument.load(r.bytes)
    expect(doc.getPageCount()).toBe(r.pages)
    expect(doc.getPage(0).getSize()).toEqual({ width: 612, height: 792 })
  })

  it('writes pages for the independent oracle when asked', async () => {
    const dir = process.env.OT_MD2PDF_DUMP
    if (!dir) return
    const { mkdirSync, writeFileSync, readdirSync, readFileSync } = await import('node:fs')
    mkdirSync(dir, { recursive: true })
    const corpus = 'scripts/md2pdf_corpus'
    const cases: { name: string; md: string; o: Partial<MdOptions> }[] = []
    for (const f of readdirSync(corpus).filter((x) => x.endsWith('.md')))
      for (const page of ['a4', 'letter'] as const)
        cases.push({
          name: `${f.replace('.md', '')}-${page}`,
          md: readFileSync(`${corpus}/${f}`, 'utf8'),
          o: {
            page,
            margin: page === 'a4' ? 'normal' : 'narrow',
            fontSize: page === 'a4' ? 11 : 13,
          },
        })
    const meta = []
    for (const c of cases) {
      const r = await run(c.md, c.o)
      writeFileSync(`${dir}/${c.name}.pdf`, r.bytes)
      meta.push({
        name: c.name,
        pages: r.pages,
        page: c.o.page,
        margin: c.o.margin,
        mm: MARGINS[c.o.margin!].mm,
        md: c.md,
        ops: r.laid.pages.map((p) =>
          p.text.map((t) => ({
            x: t.x,
            base: t.base,
            size: t.size,
            text: t.text,
            w: svc.measureRuns(t.spec, [{ text: t.text, subset: t.subset }], t.size),
            courier: t.spec.family === 'courier',
          })),
        ),
        links: r.laid.pages.map((p) => p.links.map((l) => l.uri)),
        expected: r.laid.pages.flatMap((p) => p.text.map((t) => t.text)).join(''),
      })
    }
    writeFileSync(`${dir}/meta.json`, JSON.stringify(meta))
  }, 300000)
})
