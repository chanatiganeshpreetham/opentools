// Bundle budget check (no dependencies). Measures what a visitor downloads for a route: the entry chunk plus the
// transitive closure of STATIC imports of that route's chunk (dynamic imports such as pdf.js are on-demand and are
// not counted). Sizes are raw, gzip (default level) and brotli (default quality).
//
// Usage: node scripts/check-bundle-budget.mjs [distDir]          fail when a budget is exceeded (used by CI)
//        node scripts/check-bundle-budget.mjs [distDir] --report  print the table only, never fail
//
// Budgets are gzip bytes, set from measured values with about 10% headroom (see docs/OPERATIONS.md). When a change
// legitimately grows a route, re-measure with --report and raise the number in the same commit, with a reason.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { brotliCompressSync, gzipSync } from 'node:zlib'

/** Chunk-name prefix per route; `null` means the entry chunk alone (the home page). */
export const ROUTES = [
  { name: 'Home (entry only)', chunk: null, budget: 115_000 },
  { name: 'JSON formatter (typical text tool)', chunk: 'JsonFormatter', budget: 122_000 },
  { name: 'Hash generator (text tool)', chunk: 'HashGenerator', budget: 122_000 },
  { name: 'Merge PDF (uses pdf-lib)', chunk: 'MergePdf', budget: 395_000 },
  { name: 'Organize PDF (pdf-lib + organiser UI)', chunk: 'OrganizePdf', budget: 410_000 },
  {
    name: 'Fill PDF form (shell; editor/pdf.js/fonts are lazy)',
    chunk: 'FillPdfForm',
    budget: 134_000,
  },
  { name: 'Edit PDF (shell; editor/pdf.js/fonts are lazy)', chunk: 'EditPdf', budget: 123_000 },
  { name: 'Compress image (image tool)', chunk: 'CompressImage', budget: 134_000 },
  { name: 'HTML to Markdown (shell; turndown is lazy)', chunk: 'HtmlToMarkdown', budget: 123_000 },
  {
    name: 'Markdown to PDF (shell; layout, pdf-lib and fonts are lazy)',
    chunk: 'MarkdownToPdf',
    budget: 123_000,
  },
]

const args = process.argv.slice(2)
const report = args.includes('--report')
const dist = args.find((a) => !a.startsWith('--')) ?? 'dist'
const assets = join(dist, 'assets')
const files = readdirSync(assets).filter((f) => f.endsWith('.js'))

function entryChunk() {
  const html = readFileSync(join(dist, 'index.html'), 'utf8')
  const m = html.match(/<script[^>]*type="module"[^>]*src="\/assets\/([^"]+\.js)"/)
  if (!m) throw new Error('entry script not found in index.html')
  return m[1]
}

function staticImports(file) {
  const src = readFileSync(join(assets, file), 'utf8')
  // Minified output uses `from"./x.js"` and bare `import"./x.js"`; dynamic `import("...")` has a parenthesis.
  const out = new Set()
  for (const m of src.matchAll(/(?:from|import)\s*"\.\/([^"]+\.js)"/g)) out.add(m[1])
  return out
}

function closure(roots) {
  const seen = new Set()
  const todo = [...roots]
  while (todo.length) {
    const f = todo.pop()
    if (seen.has(f)) continue
    seen.add(f)
    for (const d of staticImports(f)) todo.push(d)
  }
  return seen
}

function sizes(set) {
  let raw = 0
  let gz = 0
  let br = 0
  for (const f of set) {
    const buf = readFileSync(join(assets, f))
    raw += buf.length
    gz += gzipSync(buf).length
    br += brotliCompressSync(buf).length
  }
  return { raw, gz, br }
}

const entry = entryChunk()
const fmt = (n) => n.toLocaleString('en-US').padStart(10)
let failed = false
console.log(`entry chunk: ${entry}`)
console.log(
  'route'.padEnd(40),
  'raw'.padStart(10),
  'gzip'.padStart(10),
  'brotli'.padStart(10),
  'budget(gz)'.padStart(11),
)
for (const r of ROUTES) {
  const roots = [entry]
  if (r.chunk) {
    const hit = files.filter((f) => f.startsWith(`${r.chunk}-`))
    if (hit.length !== 1) {
      console.error(`cannot find exactly one chunk for ${r.chunk}: ${hit.join(', ') || 'none'}`)
      process.exit(1)
    }
    roots.push(hit[0])
  }
  const s = sizes(closure(roots))
  const over = s.gz > r.budget
  if (over) failed = true
  console.log(
    r.name.padEnd(40),
    fmt(s.raw),
    fmt(s.gz),
    fmt(s.br),
    fmt(r.budget).padStart(11),
    over ? ' OVER BUDGET' : '',
  )
}
if (failed && !report) {
  console.error(
    'Bundle budget exceeded. Find what added the weight (a static import of a heavy library into shared code?)',
  )
  process.exit(1)
}
