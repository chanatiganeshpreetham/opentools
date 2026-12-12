// Build-time SEO output (no dependencies). Used by the `opentools-seo` plugin in vite.config.ts and by
// scripts/seo.test.ts. For every real client route it writes a copy of the built SPA shell with a correct <head>
// (title, description, canonical, Open Graph, Twitter, JSON-LD) and a short <noscript> summary for crawlers. The
// app itself is unchanged: React still renders everything client-side.
//
// The route list is derived from src/App.tsx (the router), never hardcoded here. Nginx serves the files with
// `try_files $uri $uri.html $uri/index.html =404`, so a client route WITHOUT a generated file would be a 404 for
// deep links. That is why generateSeo() fails the build if the router has a route shape it does not understand.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { ToolDefinition } from '../src/api/client.ts'
import {
  HOME_DESCRIPTION,
  HOME_TITLE,
  SITE_NAME,
  toolDescription,
  toolTitle,
} from '../src/lib/site/meta.ts'

const OG_IMAGE_ALT =
  'OpenTools: free, private online tools for PDFs, images, text, data and developers'

export type SeoTool = Pick<
  ToolDefinition,
  'id' | 'name' | 'description' | 'processing_mode' | 'category' | 'privacy' | 'limits'
>

export interface RouteDef {
  /** URL path, e.g. "/", "/about", "/tools/merge-pdf". */
  path: string
  kind: 'home' | 'static' | 'tool'
  /** Output file relative to the dist directory. */
  file: string
  tool?: SeoTool
  /** Page component name from the router (static routes only), used to read its title and description. */
  component?: string
}

// ---------------------------------------------------------------------------------------------------------
// Escaping

export function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** JSON for a <script type="application/ld+json"> block: `<` etc. are escaped so the data can never close the tag. */
export function jsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

/** Validates SITE_URL (origin only, no path). Returns '' when unset: the build then emits no absolute URLs. */
export function normaliseSite(raw: string | undefined): string {
  const v = (raw ?? '').trim().replace(/\/+$/, '')
  if (!v) return ''
  let u: URL
  try {
    u = new URL(v)
  } catch {
    throw new Error(`SITE_URL is not a valid URL: ${v}`)
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('SITE_URL must be http(s)')
  if (u.pathname !== '/' || u.search || u.hash || u.username || u.password)
    throw new Error('SITE_URL must be an origin only, e.g. https://tools.example.com')
  return u.origin
}

// ---------------------------------------------------------------------------------------------------------
// Routes, derived from the router source

/** Parses `<Route ...>` elements of App.tsx. Understands `index`, literal paths, one `:toolId` route and `*`. */
export function listRoutes(
  appSource: string,
  tools: SeoTool[],
): { routes: RouteDef[]; hasCatchAll: boolean } {
  const routes: RouteDef[] = []
  let hasCatchAll = false
  const seen = new Set<string>()
  const add = (r: RouteDef) => {
    if (seen.has(r.path)) throw new Error(`duplicate route ${r.path}`)
    seen.add(r.path)
    routes.push(r)
  }
  for (const m of appSource.matchAll(/<Route\b([^>]*?)\/?>/gs)) {
    const attrs = m[1] ?? ''
    const element = /element=\{<\s*(\w+)/.exec(attrs)?.[1]
    if (/\bindex\b/.test(attrs) && !/\bpath=/.test(attrs)) {
      if (!element) throw new Error('index route without an element')
      add({ path: '/', kind: 'home', file: 'index.html', component: element })
      continue
    }
    const p = /\bpath="([^"]*)"/.exec(attrs)?.[1]
    if (p === undefined) continue // layout route (no path): nothing to generate
    if (p === '*') {
      hasCatchAll = true
      continue
    }
    if (p === 'tools/:toolId') {
      for (const t of tools)
        add({ path: `/tools/${t.id}`, kind: 'tool', file: `tools/${t.id}.html`, tool: t })
      continue
    }
    if (/[:*?]/.test(p) || p.includes('/'))
      throw new Error(
        `Router path "${p}" has a shape scripts/seo.ts does not know how to prerender. ` +
          'Teach listRoutes() about it, otherwise deep links to it would be 404s behind Nginx.',
      )
    if (!element) throw new Error(`route ${p} has no element`)
    add({ path: `/${p}`, kind: 'static', file: `${p}.html`, component: element })
  }
  if (!routes.some((r) => r.kind === 'home')) throw new Error('no index route found in App.tsx')
  return { routes, hasCatchAll }
}

/** Title and description of a static page, read from its own useDocumentMeta('title', 'description') call. */
export function staticPageMeta(
  pageSource: string,
  component: string,
): { title: string; description: string } {
  const m = /useDocumentMeta\(\s*'((?:[^'\\]|\\.)*)'\s*,\s*'((?:[^'\\]|\\.)*)'\s*,?\s*\)/s.exec(
    pageSource,
  )
  if (!m)
    throw new Error(`cannot read useDocumentMeta('title', 'description') from page ${component}`)
  const unescape = (s: string) => s.replace(/\\(.)/g, '$1')
  return { title: unescape(m[1] ?? ''), description: unescape(m[2] ?? '') }
}

// ---------------------------------------------------------------------------------------------------------
// Head and noscript

const APP_CATEGORY: Record<string, string> = {
  pdf: 'BusinessApplication',
  data: 'BusinessApplication',
  business: 'BusinessApplication',
  image: 'MultimediaApplication',
  developer: 'DeveloperApplication',
}

interface PageMeta {
  title: string
  description: string
  canonical?: string
  jsonLd?: unknown
  noscript: string
  noindex?: boolean
}

/** Meta descriptions are cut at a word boundary with an ellipsis (about 155 characters), never mid-word. */
export function fitDescription(text: string, max = 155): string {
  const t = text.trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max - 1)
  const at = cut.lastIndexOf(' ')
  const base = at > max * 0.6 ? cut.slice(0, at) : cut
  return `${base.replace(/[\s.,;:!?-]+$/, '')}\u2026`
}

function replaceOnce(html: string, re: RegExp, to: string, label: string): string {
  if (!re.test(html)) throw new Error(`index.html has no ${label}; update scripts/seo.ts`)
  return html.replace(re, () => to) // function form: `$` in the replacement text is literal
}

const NOSCRIPT_NOTE =
  'OpenTools needs JavaScript to run its tools in your browser. Nothing is uploaded when it is off; the tools simply cannot start.'

function toolMeta(t: SeoTool, site: string): PageMeta {
  const title = toolTitle(t)
  const description = fitDescription(toolDescription(t))
  const url = site ? `${site}/tools/${t.id}` : undefined
  const limits = t.limits?.notes ? `<p>${esc(t.limits.notes)}</p>` : ''
  return {
    title,
    description,
    canonical: url,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: t.name,
      description: t.description,
      ...(url ? { url } : {}),
      applicationCategory: APP_CATEGORY[t.category] ?? 'UtilitiesApplication',
      operatingSystem: 'Any (web browser)',
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    noscript:
      `<h1>${esc(t.name)}</h1><p>${esc(t.description)}</p><p>${esc(t.privacy)}</p>${limits}` +
      `<p>${esc(NOSCRIPT_NOTE)}</p><p><a href="/">All ${esc(SITE_NAME)} tools</a></p>`,
  }
}

function homeMeta(tools: SeoTool[], site: string): PageMeta {
  const list = tools
    .map((t) => `<li><a href="/tools/${esc(t.id)}">${esc(t.name)}</a>: ${esc(t.description)}</li>`)
    .join('')
  return {
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    canonical: site ? `${site}/` : undefined,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: SITE_NAME,
      description: HOME_DESCRIPTION,
      ...(site ? { url: `${site}/` } : {}),
    },
    noscript:
      `<h1>${esc(SITE_NAME)}</h1><p>${esc(HOME_DESCRIPTION)}</p><p>${esc(NOSCRIPT_NOTE)}</p><ul>${list}</ul>` +
      '<p><a href="/privacy">Privacy</a> | <a href="/about">About and licences</a></p>',
  }
}

function staticMeta(
  path: string,
  page: { title: string; description: string },
  site: string,
): PageMeta {
  return {
    title: page.title,
    description: page.description,
    canonical: site ? `${site}${path}` : undefined,
    noscript:
      `<h1>${esc(page.title.replace(/\s*\|\s*OpenTools$/, ''))}</h1><p>${esc(page.description)}</p>` +
      `<p>${esc(NOSCRIPT_NOTE)}</p><p><a href="/">All ${esc(SITE_NAME)} tools</a></p>`,
  }
}

/** Returns `shell` with this page's head and noscript. Every replacement must match, or the build fails. */
export function renderPage(shell: string, page: PageMeta): string {
  const title = esc(page.title)
  const desc = esc(page.description)
  let html = shell
  html = replaceOnce(html, /<title>[\s\S]*?<\/title>/, `<title>${title}</title>`, '<title>')
  html = replaceOnce(
    html,
    /<meta\s+name="description"[^>]*>/,
    `<meta name="description" content="${desc}" />`,
    'meta description',
  )
  // Tolerant of Prettier wrapping the tag over several lines (the old regex missed this one).
  html = replaceOnce(
    html,
    /<meta\s+property="og:title"[^>]*>/,
    `<meta property="og:title" content="${title}" />`,
    'og:title',
  )
  html = replaceOnce(
    html,
    /<meta\s+property="og:description"[^>]*>/,
    `<meta property="og:description" content="${desc}" />`,
    'og:description',
  )
  const extra: string[] = [
    `<meta property="og:site_name" content="${esc(SITE_NAME)}" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${desc}" />`,
  ]
  if (page.canonical) {
    // Link-preview image: social sites need an absolute URL, so it exists only when SITE_URL is set.
    const image = new URL('/og-image.png', page.canonical).href
    extra.unshift(
      `<link rel="canonical" href="${esc(page.canonical)}" />`,
      `<meta property="og:url" content="${esc(page.canonical)}" />`,
      `<meta property="og:image" content="${esc(image)}" />`,
      '<meta property="og:image:type" content="image/png" />',
      '<meta property="og:image:width" content="1200" />',
      '<meta property="og:image:height" content="630" />',
      `<meta property="og:image:alt" content="${esc(OG_IMAGE_ALT)}" />`,
      '<meta name="twitter:card" content="summary_large_image" />',
      `<meta name="twitter:image" content="${esc(image)}" />`,
    )
  } else {
    extra.push('<meta name="twitter:card" content="summary" />')
  }
  if (page.noindex) extra.unshift('<meta name="robots" content="noindex" />')
  if (page.jsonLd) extra.push(`<script type="application/ld+json">${jsonLd(page.jsonLd)}</script>`)
  html = replaceOnce(html, /[ \t]*<\/head>/, `    ${extra.join('\n    ')}\n  </head>`, '</head>')
  html = replaceOnce(
    html,
    /<noscript[\s\S]*?<\/noscript\s*>/,
    `<noscript>${page.noscript}</noscript>`,
    '<noscript>',
  )
  return html
}

// ---------------------------------------------------------------------------------------------------------
// Sitemap and robots

export function sitemapXml(site: string, paths: string[]): string {
  const body = paths.map((p) => `  <url><loc>${esc(site + p)}</loc></url>`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`
}

export function robotsTxt(site: string): string {
  // The API is not a page; keeping crawlers out of it saves their budget. No Sitemap line without a known origin.
  let r = 'User-agent: *\nAllow: /\nDisallow: /api/\n'
  if (site) r += `\nSitemap: ${site}/sitemap.xml\n`
  return r
}

// ---------------------------------------------------------------------------------------------------------
// Orchestration

export interface GenerateOptions {
  /** Directory of the built app (contains index.html). */
  outDir: string
  /** Project root (contains src/App.tsx, src/pages, src/generated/tools.json). */
  root: string
  site?: string
}

export interface GenerateResult {
  routes: RouteDef[]
  files: string[]
  sitemap: boolean
}

function write(outDir: string, rel: string, content: string, files: string[]) {
  const p = join(outDir, rel)
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, content)
  files.push(rel)
}

export function generateSeo(opts: GenerateOptions): GenerateResult {
  const { outDir, root } = opts
  const site = normaliseSite(opts.site)
  const shell = readFileSync(join(outDir, 'index.html'), 'utf8') // the untouched SPA shell
  const tools = JSON.parse(
    readFileSync(join(root, 'src/generated/tools.json'), 'utf8'),
  ) as (SeoTool & {
    availability?: string
  })[]
  const appSource = readFileSync(join(root, 'src/App.tsx'), 'utf8')
  const { routes, hasCatchAll } = listRoutes(appSource, tools)
  const files: string[] = []

  for (const r of routes) {
    let meta: PageMeta
    if (r.kind === 'home') meta = homeMeta(tools, site)
    else if (r.kind === 'tool') meta = toolMeta(r.tool as SeoTool, site)
    else {
      const src = readFileSync(join(root, 'src/pages', `${r.component}.tsx`), 'utf8')
      meta = staticMeta(r.path, staticPageMeta(src, r.component ?? ''), site)
    }
    write(outDir, r.file, renderPage(shell, meta), files)
  }

  // Unknown paths: Nginx answers 404 with this shell (error_page 404 /404.html); the client router then shows its
  // NotFound page. noindex so nothing that ever reaches it is indexed; no canonical.
  if (hasCatchAll) {
    write(
      outDir,
      '404.html',
      renderPage(shell, {
        title: `Page not found | ${SITE_NAME}`,
        description: 'This page does not exist.',
        noindex: true,
        noscript: `<h1>Page not found</h1><p>There is nothing at this address.</p><p><a href="/">All ${esc(SITE_NAME)} tools</a></p>`,
      }),
      files,
    )
  }

  write(outDir, 'robots.txt', robotsTxt(site), files)
  if (site) {
    write(
      outDir,
      'sitemap.xml',
      sitemapXml(
        site,
        routes.map((r) => r.path),
      ),
      files,
    )
  }
  return { routes, files, sitemap: Boolean(site) }
}
