import fixtures from './markdown.fixtures.json'
import { parseOnly, renderMarkdown, wrapDocument } from './markdown'

/** Parse to a DOM and serialise back, so quoting and whitespace differences between implementations disappear. */
function norm(html: string): string {
  const t = document.createElement('template')
  t.innerHTML = html.replace(/>\s+</g, '><').trim()
  const walk = (n: Node) => {
    for (const c of Array.from(n.childNodes)) {
      if (c.nodeType === 3) c.textContent = (c.textContent ?? '').replace(/\s+/g, ' ')
      else walk(c)
    }
    n.normalize()
  }
  walk(t.content)
  return t.innerHTML
    .replace(/<(\/?)s>/g, '<$1del>')
    .replace(/ style="text-align:(\w+)"/g, ' align="$1"')
    .replace(/\s+</g, '<')
    .replace(/>\s+/g, '>')
    .trim()
}

describe('parser agrees with markdown-it-py on 27 documents', () => {
  it.each(fixtures.map((f, i) => [i, f] as const))('example %i', (_i, f) => {
    expect(norm(parseOnly(f.md))).toBe(norm(f.html))
  })
})

const XSS = [
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '[click](javascript:alert(1))',
  '[click](JaVaScRiPt:alert(1))',
  '[click](  javascript:alert(1))',
  '[click](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)',
  '<iframe src="https://evil.example"></iframe>',
  '<svg onload=alert(1)><script>alert(2)</script></svg>',
  '<svg><use href="data:image/svg+xml,<svg id=x xmlns=http://www.w3.org/2000/svg><script>alert(1)</script></svg>#x"/></svg>',
  '<a href="https://x.example" onclick="alert(1)">x</a>',
  '<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=alert(1)&gt;">',
  '<svg><p><style><a id="</style><img src=1 onerror=alert(1)>">',
  '<noscript><p title="</noscript><img src=x onerror=alert(1)>">',
  '<form><math><mtext></form><form><mglyph><style></math><img src onerror=alert(1)>',
  '<object data="javascript:alert(1)"></object><embed src="javascript:alert(1)">',
  '<style>@import "https://evil.example/x.css"; body{background:url(https://evil.example)}</style>',
  '<div style="background:url(javascript:alert(1))">x</div>',
  '<form action="https://evil.example"><input name=pw type=password><button>Go</button></form>',
  '<a href="//evil.example/x" target="_blank">protocol-relative</a>',
  '![x](https://tracker.example/pixel.gif)',
  '<img src="https://tracker.example/pixel.gif" srcset="https://tracker.example/2x.gif 2x">',
  '<meta http-equiv="refresh" content="0;url=https://evil.example"><base href="https://evil.example/">',
  '`<script>alert(1)</script>`\n\n```html\n<img src=x onerror=alert(1)>\n```',
  '<details open ontoggle=alert(1)>x</details>',
  '<a href="&#106;avascript:alert(1)">entity</a>',
  '<a href="java\tscript:alert(1)">tab</a>',
]

function inspect(html: string): string[] {
  const t = document.createElement('template')
  t.innerHTML = html
  const problems: string[] = []
  for (const el of Array.from(t.content.querySelectorAll('*'))) {
    const tag = el.tagName.toLowerCase()
    if (
      [
        'script',
        'style',
        'iframe',
        'object',
        'embed',
        'svg',
        'math',
        'form',
        'meta',
        'base',
        'link',
        'button',
        'textarea',
      ].includes(tag)
    )
      problems.push(`tag ${tag}`)
    for (const a of Array.from(el.attributes)) {
      if (a.name.startsWith('on')) problems.push(`attr ${a.name}`)
      if (a.name === 'style' || a.name === 'srcset') problems.push(`attr ${a.name}`)
      if (
        ['href', 'src', 'xlink:href'].includes(a.name) &&
        /^\s*(javascript|vbscript|data:text)/i.test(
          [...a.value].filter((ch) => ch.charCodeAt(0) > 32).join(''),
        )
      )
        problems.push(`url ${a.name}`)
    }
    if (
      tag === 'img' &&
      el.getAttribute('src') &&
      !/^data:image\//.test(el.getAttribute('src') ?? '')
    )
      problems.push('remote img')
    if (
      tag === 'a' &&
      el.hasAttribute('href') &&
      !(el.getAttribute('rel') ?? '').includes('noopener')
    )
      problems.push('link without rel')
    if (tag === 'a' && /^\s*\/\//.test(el.getAttribute('href') ?? ''))
      problems.push('protocol-relative link')
  }
  return problems
}

describe('heading levels', () => {
  it('moves user headings down two levels, caps at h6, and also handles raw HTML headings', () => {
    const h = renderMarkdown('# a\n\n## b\n\n#### c\n\n###### d\n\n<h1>raw</h1>').html
    expect(h).toContain('<h3>a</h3>')
    expect(h).toContain('<h4>b</h4>')
    expect(h).toContain('<h6>c</h6>')
    expect(h).toContain('<h6>d</h6>')
    expect(h).toContain('<h3>raw</h3>')
    expect(/<h[12][ >]/.test(h)).toBe(false)
  })
})

describe('sanitiser: every hostile sample renders inert', () => {
  it.each(XSS.map((x, i) => [i, x] as const))('sample %i', (_i, x) => {
    const { html } = renderMarkdown(x)
    expect(inspect(html)).toEqual([])
    // mutation check: re-parsing and re-serialising the sanitised output must not create anything dangerous
    const t = document.createElement('div')
    t.innerHTML = html
    expect(inspect(t.innerHTML)).toEqual([])
  })
  it('keeps normal content: headings, tables, code, safe links, task list checkboxes (disabled), data images', () => {
    const r = renderMarkdown(
      '# T\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n- [ ] todo\n\n[ok](https://example.com) [rel](/p) [mail](mailto:a@b.c)\n\n![i](data:image/png;base64,iVBORw0KGgo=)\n\n`code`',
    )
    expect(r.html).toContain('<h3>T</h3>')
    expect(r.html).not.toContain('<h1')
    expect(r.html).toContain('<table>')
    expect(r.html).toContain('href="https://example.com"')
    expect(r.html).toContain('rel="noopener noreferrer"')
    expect(r.html).toContain('href="/p"')
    expect(r.html).toContain('href="mailto:a@b.c"')
    expect(r.html).toContain('src="data:image/png;base64,iVBORw0KGgo="')
    expect(r.html.match(/<input(?=[^>]*type="checkbox")(?=[^>]*disabled)[^>]*>/g)).toHaveLength(2)
    expect(r.blockedImages).toBe(0)
  })
  it('counts removed remote images and handles empty and huge input', () => {
    expect(
      renderMarkdown('![a](https://x.example/p.png) ![b](https://y.example/q.png)').blockedImages,
    ).toBe(2)
    expect(renderMarkdown('').html).toBe('')
    expect(() => renderMarkdown('x'.repeat(6_000_000))).toThrow()
    expect(renderMarkdown('<'.repeat(20000)).html.length).toBeGreaterThan(0)
  })
  it('the downloadable document carries a locked-down CSP and an escaped title', () => {
    const d = wrapDocument('<p>x</p>', 'A <b>"t"</b>')
    expect(d).toContain("default-src 'none'")
    expect(d).toContain('<title>A &lt;b&gt;&quot;t&quot;&lt;/b&gt;</title>')
  })
})

describe('QA D14: export keeps heading levels; task checkboxes are named', () => {
  it('preview is demoted but exportHtml keeps h1/h2 as written', () => {
    const r = renderMarkdown('# Title\n\n## Sub')
    expect(r.html).toContain('<h3>Title</h3>')
    expect(r.exportHtml).toContain('<h1>Title</h1>')
    expect(r.exportHtml).toContain('<h2>Sub</h2>')
    expect(wrapDocument(r.exportHtml)).toContain('<h1>Title</h1>')
  })
  it('every task-list checkbox has an accessible name and stays disabled', () => {
    const r = renderMarkdown('- [x] buy milk\n- [ ] call **Ann**\n  - [ ] nested item\n')
    const t = document.createElement('div')
    t.innerHTML = r.html
    const boxes = Array.from(t.querySelectorAll('input[type=checkbox]'))
    expect(boxes.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Completed: buy milk',
      'Not completed: call Ann',
      'Not completed: nested item',
    ])
    expect(boxes.every((b) => b.hasAttribute('disabled'))).toBe(true)
  })
  it('a hostile aria-label in the source cannot override the name', () => {
    const r = renderMarkdown('<input type="checkbox" aria-label="evil" checked> x')
    expect(r.html).not.toContain('evil')
  })
})
