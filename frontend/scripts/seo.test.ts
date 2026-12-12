import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
  fitDescription,
  generateSeo,
  jsonLd,
  listRoutes,
  normaliseSite,
  type SeoTool,
} from './seo.ts'

const root = process.cwd()
const tools = JSON.parse(readFileSync(join(root, 'src/generated/tools.json'), 'utf8')) as SeoTool[]
const appSource = readFileSync(join(root, 'src/App.tsx'), 'utf8')
const shell = readFileSync(join(root, 'index.html'), 'utf8')
const scratch: string[] = []

function fakeDist(): string {
  const d = mkdtempSync(join(tmpdir(), 'ot-seo-'))
  scratch.push(d)
  writeFileSync(join(d, 'index.html'), shell)
  return d
}
afterAll(() => scratch.forEach((d) => rmSync(d, { recursive: true, force: true })))

const attr = (html: string, re: RegExp) => re.exec(html)?.[1]

describe('route list is derived from the router', () => {
  const { routes, hasCatchAll } = listRoutes(appSource, tools)
  it('has home, the static pages, every tool and a catch-all', () => {
    const paths = routes.map((r) => r.path)
    expect(paths).toContain('/')
    expect(paths).toContain('/about')
    expect(paths).toContain('/privacy')
    for (const t of tools) expect(paths).toContain(`/tools/${t.id}`)
    expect(paths.length).toBe(new Set(paths).size)
    expect(hasCatchAll).toBe(true)
  })
  it('refuses router shapes it cannot prerender, so deep links cannot silently break', () => {
    const src = appSource.replace('path="about"', 'path="docs/:slug"')
    expect(() => listRoutes(src, tools)).toThrow(/does not know how to prerender/)
  })
})

describe('generated output (what Nginx serves with try_files $uri $uri.html $uri/index.html =404)', () => {
  const out = fakeDist()
  const res = generateSeo({ outDir: out, root, site: 'https://tools.example.test/' })

  it('has an output file for every router path (no deep link becomes a 404)', () => {
    for (const r of res.routes) {
      const served = r.path === '/' ? join(out, 'index.html') : join(out, `${r.path.slice(1)}.html`)
      expect(existsSync(served), r.path).toBe(true)
    }
    expect(existsSync(join(out, '404.html'))).toBe(true)
  })

  it('404.html is noindex and has no canonical', () => {
    const h = readFileSync(join(out, '404.html'), 'utf8')
    expect(h).toContain('<meta name="robots" content="noindex" />')
    expect(h).not.toContain('rel="canonical"')
    expect(h).toContain('<div id="root"></div>')
  })

  it('every page has its own title, description, og:description, canonical and valid JSON-LD', () => {
    const titles = new Set<string>()
    const descriptions = new Set<string>()
    for (const r of res.routes) {
      const h = readFileSync(join(out, r.file), 'utf8')
      const title = attr(h, /<title>([^<]*)<\/title>/)
      const desc = attr(h, /<meta name="description" content="([^"]*)"/)
      expect(title, r.path).toBeTruthy()
      expect(attr(h, /<meta property="og:description" content="([^"]*)"/), r.path).toBe(desc)
      expect(attr(h, /<meta property="og:title" content="([^"]*)"/), r.path).toBe(title)
      expect(attr(h, /<meta name="twitter:description" content="([^"]*)"/), r.path).toBe(desc)
      expect(attr(h, /<link rel="canonical" href="([^"]*)"/), r.path).toBe(
        `https://tools.example.test${r.path === '/' ? '/' : r.path}`,
      )
      expect(h.match(/<title>/g)?.length).toBe(1)
      expect(h.match(/name="description"/g)?.length).toBe(1)
      expect(h.match(/property="og:description"/g)?.length).toBe(1)
      expect(h).toContain('<noscript><h1>')
      expect(h).toContain('<div id="root"></div>')
      expect(h).toContain('/src/main.tsx') // the shell's script is kept
      titles.add(title ?? '')
      descriptions.add(desc ?? '')
      const ld = attr(h, /<script type="application\/ld\+json">([^<]*)<\/script>/)
      if (r.kind === 'static') {
        expect(ld, r.path).toBeUndefined()
        continue
      }
      expect(ld, r.path).toBeTruthy()
      const data = JSON.parse(ld ?? '{}') as Record<string, unknown>
      if (r.kind === 'tool') {
        expect(data['@type']).toBe('WebApplication')
        expect(data.name).toBe(r.tool?.name)
        expect(data.offers).toMatchObject({ '@type': 'Offer', price: '0' })
        expect(data.applicationCategory).toBeTruthy()
      }
    }
    // Titles are unique; descriptions may repeat only if two tools genuinely share text.
    expect(titles.size).toBe(res.routes.length)
    expect(descriptions.size).toBeGreaterThan(res.routes.length - 3)
  })

  it('writes sitemap.xml with every route and robots.txt pointing at it', () => {
    const xml = readFileSync(join(out, 'sitemap.xml'), 'utf8')
    for (const r of res.routes)
      expect(xml).toContain(`<loc>https://tools.example.test${r.path}</loc>`)
    expect(xml).not.toContain('404')
    const robots = readFileSync(join(out, 'robots.txt'), 'utf8')
    expect(robots).toContain('Sitemap: https://tools.example.test/sitemap.xml')
    expect(robots).toContain('Allow: /')
  })

  it('without SITE_URL: no sitemap, no Sitemap line, no canonical, no invented domain', () => {
    const o = fakeDist()
    const r = generateSeo({ outDir: o, root, site: '' })
    expect(r.sitemap).toBe(false)
    expect(existsSync(join(o, 'sitemap.xml'))).toBe(false)
    expect(readFileSync(join(o, 'robots.txt'), 'utf8')).not.toContain('Sitemap')
    const h = readFileSync(join(o, 'tools', `${tools[0]?.id}.html`), 'utf8')
    expect(h).not.toContain('rel="canonical"')
    expect(h).not.toContain('og:url')
    expect(h).not.toContain('og:image')
    expect(h).toContain('name="twitter:card" content="summary"')
    expect(h).not.toMatch(/https?:\/\/(?!schema\.org)/)
  })
})

describe('escaping', () => {
  it('escapes registry text in attributes, body and JSON-LD', () => {
    const evil = '</title><script>alert(1)</script>"&\'$&'
    const r = mkdtempSync(join(tmpdir(), 'ot-seo-root-'))
    scratch.push(r)
    mkdirSync(join(r, 'src/generated'), { recursive: true })
    mkdirSync(join(r, 'src/pages'), { recursive: true })
    cpSync(join(root, 'src/App.tsx'), join(r, 'src/App.tsx'))
    for (const f of readdirSync(join(root, 'src/pages')))
      cpSync(join(root, 'src/pages', f), join(r, 'src/pages', f), { recursive: true })
    const bad = {
      ...(tools[0] as SeoTool),
      id: 'evil',
      name: evil,
      description: evil,
      privacy: evil,
    }
    writeFileSync(join(r, 'src/generated/tools.json'), JSON.stringify([bad]))
    const out = fakeDist()
    generateSeo({ outDir: out, root: r, site: 'https://tools.example.test' })
    const h = readFileSync(join(out, 'tools/evil.html'), 'utf8')
    expect(h).not.toContain('<script>alert(1)')
    expect(h).not.toContain('</title><script>')
    expect((h.match(/<script/g) ?? []).length).toBe(3) // theme-init, module entry, ld+json
    const ld = attr(h, /<script type="application\/ld\+json">([^<]*)<\/script>/)
    expect((JSON.parse(ld ?? '{}') as { name: string }).name).toBe(evil)
    expect(h).toContain('&lt;/title&gt;')
    expect(h).toContain('$&amp;') // `$&` stayed literal (no regex replacement patterns)
  })

  it('jsonLd never emits a raw angle bracket', () => {
    expect(jsonLd({ a: '</script><b>&' })).not.toMatch(/[<>&]/)
  })
})

describe('descriptions', () => {
  it('are never cut mid-word and stay near 155 characters, for every tool', () => {
    const out = fakeDist()
    generateSeo({ outDir: out, root, site: '' })
    for (const tool of tools) {
      const h = readFileSync(join(out, 'tools', `${tool.id}.html`), 'utf8')
      const d = (attr(h, /<meta name="description" content="([^"]*)"/) ?? '').replace(/&amp;/g, '&')
      expect(d.length, tool.id).toBeGreaterThan(20)
      expect(d.length, tool.id).toBeLessThanOrEqual(156)
      if (d.endsWith('\u2026')) {
        const stem = d.slice(0, -1)
        const full = tool.description + ' '
        const next = full.charAt(stem.length)
        if (full.startsWith(stem)) expect(next === ' ' || next === '', tool.id).toBe(true)
      }
    }
  })
  it('fitDescription truncates at a word boundary', () => {
    const long = 'word '.repeat(60)
    const r = fitDescription(long)
    expect(r.length).toBeLessThanOrEqual(155)
    expect(r.endsWith('word\u2026')).toBe(true)
    expect(fitDescription('short text')).toBe('short text')
  })
})

describe('normaliseSite', () => {
  it('accepts an origin, strips trailing slashes, rejects the rest', () => {
    expect(normaliseSite(undefined)).toBe('')
    expect(normaliseSite('  ')).toBe('')
    expect(normaliseSite('https://a.example/')).toBe('https://a.example')
    expect(() => normaliseSite('ftp://a.example')).toThrow()
    expect(() => normaliseSite('https://a.example/sub')).toThrow()
    expect(() => normaliseSite('not a url')).toThrow()
  })
})
