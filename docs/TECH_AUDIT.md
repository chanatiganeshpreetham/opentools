# Technical audit (2026-12-12)

Scope: performance, SEO, PWA, i18n, platform features, operations, security quick review. Read-only audit of the repo at
`main` (clean tree) and the live site `https://opentools.crasenimpharma.in`. Nothing was edited, committed or deployed.

## How numbers were obtained
- Bundle numbers: `npx vite build --outDir <scratch> --emptyOutDir` with `SITE_URL=https://opentools.crasenimpharma.in`, then a
  script that follows the static `from"./x.js"` imports of each route chunk and sums raw, gzip (level default) and brotli
  (default quality) sizes of the transitive closure (entry chunk included). Dynamic imports (pdf.js, wasm, fonts) are NOT in these totals.
- Live headers: `curl -I` / `curl -D -` against the live site on 2026-12-12 around 10:05 UTC.
- Live `index-*.js` on the server (`index-DZK3f6E7.js`, 344,562 bytes) has the same byte size as my local build's entry
  (`index-Ci5OSVmB.js`, 344,562 bytes) but a different hash, so the local numbers are representative, not byte-identical.

## NOT measured (be honest about it)
- Runtime memory ceilings and main-thread block times for large PDFs/images (no instrumented browser run; only static reading of code and limits).
- Real mobile-network load times, Lighthouse scores, Core Web Vitals, axe results (not installed in the repo; I did not add them).
- Docker image sizes, container memory/CPU under concurrent optimize jobs (no Docker on this machine: `docker: command not found`).
- Behaviour of the CSP with `style-src` tightened (not tested in a browser).
- Whether the host Nginx (Ubuntu, 1.18.0) config matches `deploy/host-nginx.opentools.conf.example` (I cannot see it; findings about it are inferences from headers).

---

## 1. Performance (measured)

### 1.1 Bundle per route (static-import closure, entry chunk included)
| Route / chunk | Raw | gzip | brotli |
|---|---:|---:|---:|
| Home (entry `index` JS only) | 344,562 B | 101,240 B | 86,534 B |
| CSS `index-*.css` | 29,970 B | 7,030 B | not measured |
| Typical pure-text tool (JSON formatter) | 929,976 B | 355,707 B | 300,891 B |
| Hash generator | 930,439 B | 355,654 B | 300,858 B |
| Merge PDF | 926,792 B | 354,269 B | 299,667 B |
| Image tools (compress/resize/crop...) | ~940,000 B | ~360,000 B | ~305,000 B |
| QR generator | 1,083,409 B | 409,215 B | 333,915 B |
| Cron explainer | 1,060,039 B | 394,851 B | 335,545 B |
| Format converter (YAML/TOML/XML) | 1,046,622 B | 392,277 B | 333,410 B |
| Markdown preview | 1,018,183 B | 384,722 B | 326,830 B |
| Extract PDF text / PDF to images | 1,368,977 / 1,368,309 B | 486,007 / 485,743 B | 408,885 / 408,621 B |

Additional on-demand weight for the pdf.js tools (fetched at runtime, not in the table): `pdf.worker.min-B3UQGf1V.js` 443,040 B raw
(133,270 B gzip); wasm files in `/pdfjs/wasm/` (openjpeg 220,817 B, quickjs-eval 469,105 B, jbig2 103,671 B, qcms 96,589 B);
`/pdfjs/cmaps/` 169 files, 1.5 MB total; `standard_fonts/` 820 KB, 16 files.

Whole build: `dist` is 7,113,978 B (7.6 MB on disk), of which `dist/assets` 3,648,075 B and `dist/pdfjs` about 3.8 MB.

### 1.2 Findings
1. **Every tool downloads pdf-lib even if it never touches a PDF.** The common chunk `shared-*.js` is 578,970 B raw / 252,330 B gzip
   and contains `@cantoo/pdf-lib` (`PDFDocument` occurs 6 times). It is statically imported by all 66 tool chunks, including Hash,
   JSON, UUID, Base64, Word counter. Cause: `src/tools/shared.tsx` (the shared drop-zone/UI used by text and image tools too)
   imports `../lib/pdf/ops` (`getPageCount`) and `../lib/pdf/errors`/`limits`, and `src/lib/zip.ts` pulls fflate. Effect: a pure
   text tool costs 355,707 B gzip instead of an estimated ~100-120 KB gzip (entry 101,240 B gzip plus a few KB; the estimate is
   derived from the table, not separately built). Fix is a code split of `shared.tsx` (move `getPageCount` usage behind a dynamic import
   or into a PDF-only wrapper). Effort S.
2. **Live static assets are served UNCOMPRESSED.** `curl -H "Accept-Encoding: gzip"` on `/assets/index-DZK3f6E7.js` returns
   `Content-Length: 344562` with no `Content-Encoding` (so ~3.4x the gzip size, ~4x brotli); the CSS returns 29,658 B with no
   encoding; `/api/v1/tools` returns 43,729 B uncompressed. Only the HTML is gzip-compressed (chunked), which suggests the host
   Nginx compresses text/html by default and the container's own `gzip on` is not applied. Likely cause (inference, not verified on the host):
   the host proxy talks HTTP/1.0 to the container (the example template has no `proxy_http_version 1.1`), and Nginx's
   `gzip_http_version` default is 1.1, so the container skips compression. Fix: add `proxy_http_version 1.1;` to the host
   template and/or `gzip_http_version 1.0;` plus `gzip_proxied any;` in `frontend/nginx/nginx.conf`. Effort S. This is the single
   biggest first-load win: the home page would drop from ~374 KB on the wire to ~108 KB (gzip numbers above).
3. **No brotli.** Nginx stable-alpine has no brotli module compiled in by default. Brotli saves a further 14.5% on the entry
   (86,534 vs 101,240 B) and 15.4% on a typical tool route. Options: precompress at build (`.br`) and serve with `brotli_static`
   (needs a module) or terminate compression at the host/CDN. Effort M.
4. **`gzip_types` is incomplete** in `nginx.conf`: no `application/wasm`, `application/manifest+json`, `application/xml`, `text/plain`
   and not the `.mjs` type; `gzip_min_length`/`gzip_vary on` unset. Live `/pdfjs/wasm/openjpeg.wasm` (220,817 B) and `.bcmap` files
   are served raw. Effort S.
5. **Caching of `/pdfjs/*` is `no-cache`** (live: `Cache-Control: no-cache` on `/pdfjs/wasm/openjpeg.wasm`, `/pdfjs/cmaps/*.bcmap`,
   `/favicon.svg`). These files are version-stable; every revisit revalidates (conditional request) per file. Hashing is not possible
   for the public/ copy, but `Cache-Control: public, max-age=604800` (or immutable with a versioned path such as `/pdfjs/6.5.438/`)
   is. Effort S.
6. **Unused 1.27 MB file shipped.** `dist/assets/pdf.worker.min-CIqJB0yW.mjs` is 1,271,915 B and is not referenced by any JS chunk
   (the `render`/`extractTextBrowser` chunks reference the 443 KB `pdf.worker.min-B3UQGf1V.js` instead). It only costs image size/disk
   (confirm in the network panel that it is never fetched). Effort S.
7. **Main-thread work.** Only two Web Workers exist (`data.worker.ts` for spreadsheets/CSV and `regex.worker.ts`). Everything else
   runs on the main thread: all pdf-lib operations (merge, split, rotate, watermark, protect-adjacent metadata, page numbers),
   all image processing (`createImageBitmap` + canvas + `toBlob` in `lib/image/process.ts`), pdf.js rendering (pdf.js has its own worker
   for parsing but canvas drawing and `toBlob` are on the main thread), hashing (`HashGenerator`, `FileChecksum`), QR, Markdown, ZIP creation via
   fflate `zipSync` (synchronous). Not measured how long they block. Highest risk by input size: merge/split/watermark of PDFs near the
   100 MB per-file limit, ZIP of many page images (`zipSync`), SHA hashing of 100 MB files, batch image compress of up to 50 files.
   Worker candidates in priority order: fflate zip (use `zip` async/`Zip` streaming), pdf-lib operations (merge/split/watermark/rotate), file hashing
   (`crypto.subtle.digest` is already async but reading into memory is not), image batch (`OffscreenCanvas` in workers is available in
   Chrome/Firefox/Safari 16.4+; verify). Effort M-L.
8. **Memory ceilings** (from `src/lib/pdf/limits.ts`, not measured at runtime): 100 MB per file, 300 MB total, 50 files, 2,000 pages,
   100 MP images, 40 MP render. Files are read fully (`file.arrayBuffer()`) and pdf-lib holds a full object model; copies (`bytes.slice()`) are made for
   workers. The tab can plausibly exceed device memory on low-end phones well below the 100 MB cap; there is no device-memory-aware
   (`navigator.deviceMemory`) limit and no measured table of "what actually works". Needs a measurement pass (Chrome DevTools heap) before
   publishing limits.
9. **Lazy loading is already good**: every tool is a route-level dynamic import (66 tool chunks plus helpers; sizes 1-9 KB each); pdf.js is lazy.
   The home page does not load pdf-lib (entry only).
10. **No font downloads, no third-party requests** (confirmed in docs; CSP is `default-src 'self'`).

---

## 2. SEO and discoverability (measured on live site)

What exists: a build-time plugin writes `dist/tools/<id>.html` (67 files, one per tool, copy of the SPA shell with `<title>` and
meta description replaced), `robots.txt` and (only when `SITE_URL` is set) `sitemap.xml`. Nginx `try_files $uri $uri.html /index.html`
serves `/tools/<id>` from `<id>.html`.

Gaps found:
1. **No sitemap on the live site.** `GET /sitemap.xml` returns HTTP 200 `text/html` (the SPA shell, a soft 404). `robots.txt` live is
   `User-agent: *` / `Allow: /` with no `Sitemap:` line. Cause: `SITE_URL` is not provided at image build (`frontend/Dockerfile` runs
   `npm run build:image` without it; `docker-compose.prod.yml` has no build arg). Verified locally that with `SITE_URL` set the plugin writes
   the sitemap. Fix: `ARG SITE_URL` in the Dockerfile + compose build arg + deploy.sh `.deploy.env` key. Effort S.
2. **Open Graph description not replaced per tool.** Live `/tools/merge-pdf` has the correct `<title>` and `description`, but
   `og:description` is still the generic site text. Cause: the plugin's regex expects `<meta property="og:description" content="...">` on one
   line, while `index.html` (Prettier-wrapped) writes the tag across lines. Fix: write the tag on one line or use a tolerant regex. Effort S.
3. **Missing tags on every page** (live check returned 0 matches): no `<link rel="canonical">`, no `og:url`, no `og:image`, no
   `twitter:card`, no JSON-LD (`SoftwareApplication`/`WebApplication`, `BreadcrumbList`), no `apple-touch-icon`. Effort S-M.
4. **Tool pages ship an empty `<div id="root">`.** Crawlers that do not execute JS see only the title and description; Google does render
   JS, but with delay and budget limits, and Bing/Yandex/social previews/AI crawlers are weaker. There is no on-page text (how to use, FAQ) in the HTML, and the
   `<noscript>` text says nothing useful for indexing.
5. **Soft 404s.** Unknown paths (`/nope`, `/.git/config`, `/docs`, `/tools/not-a-tool`) return HTTP 200 with the SPA shell. React renders NotFound
   client-side, but crawlers see a 200 and may index junk; no `noindex` on the NotFound state. Fix: generate a list of valid tool IDs in the nginx
   config (or a `map`) and return 404 for others, or serve a static `404.html` with `error_page 404`. Effort S-M.
6. **`/manifest.webmanifest` is served as `application/octet-stream`** (live), the `.mjs` type is patched but not `.webmanifest`.
   Effort S (`types { application/manifest+json webmanifest; }`).
7. Static prerendering vs SSR:
   - *Current head-only prerender* is the right base. Extend it to **real static prerender** (HTML body per tool) at build time: render each tool landing
     (intro, how-to steps, limits, privacy statement, FAQ) with `react-dom/server` (`renderToString`) from the same registry data, then hydrate. The
     tools themselves are client-only, so only a static "about this tool" block needs to be prerendered. Candidate libraries (licences from memory, verify before
     adoption): `vite-react-ssg` (MIT), `vite-prerender-plugin` (MIT). Or hand-roll with `renderToString` in the existing plugin (no new dependency; recommended).
   - *SSR (Node server)* would add a runtime service, violates the "modular monolith, no extra services" spirit, and gives no benefit because the
     content is static per tool. Not recommended.
   - Effort for static body prerender: M.
8. Duplicated metadata logic: `toolTitle/toolDescription` in `src/lib/site/meta.ts` is shared with the vite plugin (good), but client-side
   `useDocumentMeta` only sets title and description; it does not update `og:*`/canonical on SPA navigation (matters for no-JS crawlers
   less, but for shared links nothing).
9. Positive: unique `<title>` (<= 60 chars rule), descriptions <= 160, `lang="en"`, mobile viewport, 301 http -> https works (live: `301 Moved Permanently`).

---

## 3. PWA / offline
- Present: `manifest.webmanifest` with only an SVG icon of `sizes: any`, `display: "browser"` (so it is explicitly not installable as a standalone app), `start_url: "/"`.
  No PNG icons (192/512, maskable), no `apple-touch-icon`, no service worker (`grep serviceWorker` in `src` returns nothing).
- Feasibility: high. 64 of 67 tools are `browser` mode. With a service worker precaching the entry, route chunks, CSS, pdf.js worker/wasm/cmaps (~5-7 MB, per the
  sizes in 1.1) the browser-only tools would work offline. The three backend tools (optimize, protect, unlock) must show an explicit "needs connection" state.
- Risks: stale-cache bugs after deploys (must version-skew handle: hashed assets are fine, `index.html` and `tools/*.html` need network-first or update prompt);
  CSP currently allows `worker-src 'self' blob:` (OK for a same-origin SW); storage quotas on iOS; `Cache-Control: no-cache` on HTML is compatible.
- Library: `vite-plugin-pwa` (MIT) with Workbox (MIT) - verify current licences and bundle impact before adoption; or a small hand-written SW
  (precache manifest generated by the existing plugin; ~100 lines, zero dependencies; preferred for the "few dependencies" policy). Effort M. Needs a
  privacy note (nothing user-related is cached; only app files).
- Only worth it after fixing compression/caching (section 1), otherwise precaching downloads uncompressed bytes.

---

## 4. Internationalisation
- Current state: English only. `<html lang="en">` is hard-coded; strings are inline JSX (no message catalog); the only locale-aware code is `Intl.Collator`
  (spreadsheet sort) and `Intl.DateTimeFormat('en-US')` in the timestamp tool. Tool names/descriptions come from the Python registry
  (`backend/app/registry/registry.py` -> `src/generated/tools.json`), so catalog text would also need translation. Routes have no locale prefix.
- Plan (staged):
  1. Extract strings: introduce a message catalog layer; key-by-component, ICU-style plurals; move registry text into per-locale JSON files that the
     generator merges (do not hand-duplicate in Python and TS).
  2. Locale routing: `/<lang>/tools/<id>` (not cookies/Accept-Language only) so each language has crawlable URLs; `hreflang` in head and sitemap `xhtml:link`; `<html lang>`.
  3. Prerender per locale (section 2).
  4. First languages by likely demand (not measured: no analytics): Spanish, Portuguese-BR, German, French, Hindi, Indonesian (guess, validate with search-console data).
- Library options (licences from memory; verify the exact pinned version before adoption): `i18next` + `react-i18next` (MIT), `@lingui/core` + `@lingui/react`
  (MIT; compile-time extraction, small runtime, ICU), `react-intl`/FormatJS (BSD-3-Clause), or the platform `Intl` APIs plus a ~1 KB hand-written `t()` for ICU-lite
  needs. For a lean bundle `lingui` or hand-rolled is preferable; `i18next` is the largest ecosystem.
- Right-to-left layouts (Arabic/Hebrew) need Tailwind logical properties audit. Effort L overall; plumbing (steps 1-2) M.

---

## 5. Platform features users expect (what exists, from code search)
| Feature | State |
|---|---|
| Multi-file drag and drop | Exists in `tools/shared.tsx` Dropzone for file tools (verify per tool); no page-wide drop target |
| Paste from clipboard (images/text) | **Absent**: no `paste` handler anywhere; only `clipboard.writeText` copy buttons in 5 files |
| Send result to another tool (chaining) | **Absent**: results are downloaded only; no in-memory handoff or "Open in..." menu |
| Batch + ZIP download | Partial: ZIP used by BatchImageTool, PdfToImages, SplitPdf, favicon, data jobs (5 `zipSync`/`zipFiles` consumers); not offered across the PDF tools generally |
| Remembered settings | **Absent** per tool; only theme, favourites and recent IDs are stored (`lib/site/saved.ts`, ids only, privacy-friendly) |
| Shareable settings URLs | **Absent**: `useSearchParams` is only used by Home search (`pages/Home.tsx`). Text tools could share non-sensitive options through the URL fragment (never file or text content) |
| Keyboard shortcuts | Minimal: `/` focus search, `?` help, `g h`, `Esc` (`components/ShortcutsDialog.tsx`); no in-tool shortcuts (Ctrl+Enter run, Ctrl+Shift+C copy) |
| Undo / reset | Not found as a platform feature (per-tool only; verify) |
| Progress and cancel | Cancel/abort appears in 12 files: data tools (worker kill), regex, hash, ExtractPdfText, PdfToImages, BatchImageTool, OptimizePdf, Protect/Unlock (`lockUi`). **Not covered**: Merge, Split, Rotate/Reorder/Delete (PageEditTools), Crop, Watermark, AddPageNumbers, PdfMetadata, ImagesToPdf and single-image tools (they run synchronously on the main thread, so cancel would need a worker first) |
| File size limit messaging | `LIMITS` constants and registry `notes`; limits are surfaced per tool via `notes`, but they are static caps (100 MB) not device-aware (see 1.2 item 8) |

---

## 6. Reliability and operations
- **Health/ready**: `/api/v1/health` (exempt from rate limiting) and `/api/v1/ready` (temp dir writable) exist and work on the live site
  (`{"status":"ready","checks":{"temp_dir_writable":true}}`). Docker HEALTHCHECK is in both Dockerfiles; compose uses `depends_on: service_healthy`.
  Gap: no check that qpdf is runnable in `ready` (verify; `OPENTOOLS_REQUIRE_QPDF` is test-only).
- **Logging**: backend logs one line per request without query/body (good). Nginx access log includes client IPs (default). No log rotation setting
  in either compose file, so Docker's default `json-file` driver grows without limit. Add `logging: {driver: json-file, options: {max-size: 10m, max-file: 3}}`. Effort S.
- **No container resource limits** in `docker-compose.prod.yml`/`docker-compose.yml`: no `mem_limit`, `cpus`, `pids_limit`. The backend allows
  2 concurrent jobs, each with `RLIMIT_AS` 1024 MB (Linux only, per the code), a 512 MB `/jobs` tmpfs and a 64 MB `/tmp` tmpfs (tmpfs counts toward container memory). Worst case
  roughly 2 x 1 GB + tmpfs + uvicorn, plus qpdf processes (their own `_limits` via `preexec_fn`) - the docs state no capacity figures were measured and I could not measure.
  Add `mem_limit: 2g` (to be tuned), `pids_limit`, `cpus` for backend. Effort S.
- **Concurrency model**: single uvicorn process (no `--workers`); each job spawns a fresh `spawn` process via `run_isolated` (re-imports pypdf each time; adds start-up latency, not measured).
  Rate-limit counters are per-process (documented) - acceptable with one process.
- **Rate-limit behind the host proxy**: container Nginx trusts `X-Forwarded-For` from 10/8, 172.16/12, 192.168/16 only (`set_real_ip_from`), then overwrites XFF for the backend with
  `$remote_addr`. This works when the host proxy sets `X-Forwarded-For $remote_addr` (the shipped template does). Limits: `limit_req` 10 r/s burst 40 per IP on `/api/`;
  backend 120 reads/20 writes per 60 s and 1 job per client. If the host proxy is ever in front of a CDN (Cloudflare), every visitor would share the CDN's address - a
  documented caveat in `docs/OPERATIONS.md` but no `CF-Connecting-IP`/`real_ip_header` variant is provided. Behaviour under real traffic: not measured.
- **Duplicate headers on API responses**: the backend adds `x-content-type-options`, `x-frame-options`, `referrer-policy`, `permissions-policy`, `content-security-policy: default-src 'none'`
  and Nginx's server-level `add_header` is inherited into `/api/` (no `add_header` inside that block), so live API responses carry two CSP headers, two `X-Frame-Options`, etc.
  Browsers apply the intersection so it is not exploitable, but it is noise. Fix: `add_header` inside `location /api/` is not needed; use `proxy_hide_header` or restructure. Effort S.
- **Error reporting without tracking**: nothing exists client-side (ErrorBoundary only). Options, privacy-preserving and self-hosted: (a) none, rely on
  GitHub issues with a "copy diagnostics" button that shows non-content info (tool id, app version, browser, error message) for the user to paste - recommended first step, M-S;
  (b) a same-origin `POST /api/v1/client-errors` sink that logs only tool id, build id and an error class with strict size limits and rate limiting (no IP stored; would need a
  privacy-page update); (c) GlitchTip (MIT, Sentry-API-compatible server; verify licence and footprint) - adds services, probably not worth it at this stage. Sentry self-hosted uses the
  FSL licence (not OSI open source); avoid under this project's policy.
- **Analytics**: not needed to run the product, and the product promise/Privacy page say none. If visitor numbers are wanted without cookies: server-side log analysis of the Nginx access log
  with GoAccess (MIT; runs offline, no JS on the site) is the least invasive. Self-hosted JS options (verify licences first): Umami (MIT), GoatCounter (EUPL-1.2),
  Plausible CE (AGPL-3.0, fails the "avoid AGPL by default" culture of CLAUDE.md), Matomo (GPL-3.0, heavy). Any JS option requires a CSP/Privacy page change and breaks the
  "no third-party requests" Playwright test unless same-origin proxied. Recommendation: GoAccess on access logs (with IP anonymisation) or nothing.
- **Monitoring/uptime**: none configured. Cheap: external pinger on `/api/v1/health` (the public check is already used by `deploy.sh`); self-hosted Uptime Kuma (MIT) on another host,
  or a free external monitor. Also monitor certificate expiry and disk (images accumulate: `deploy.sh` retains 3 versions).
- **Backups**: none needed (stateless); keep `.deploy.env` and the host Nginx file in the operator's own notes.
- **Docker image sizes**: not measured (no Docker locally). Base images: `python:3.12-slim` + qpdf (backend) and `nginxinc/nginx-unprivileged:stable-alpine` + 7.1 MB dist (web); the web image
  also carries the unused 1.27 MB `.mjs`.
- **Rollback**: documented as manual; deploy.sh does not auto-rollback on a failed health check and leaves the broken version running (design choice, documented).
- **CI gaps** (from `.github/workflows/ci.yml`): Playwright runs **Chromium only** (`playwright install --with-deps chromium`; projects are Desktop Chrome and Pixel 7 = also Chromium), so
  Firefox and WebKit/Safari are never exercised - notable because the app relies on `createImageBitmap` options, `OffscreenCanvas`-like APIs, module workers and wasm; no Lighthouse CI
  and no bundle-size budget (finding 1.2 item 1 would have been caught); no axe in e2e (`@axe-core/playwright` is not in `package.json`; `e2e/review-a11y.spec.ts` is hand-written);
  e2e runs against `vite preview`, not the production Nginx image, so compression/headers/try_files are untested there (the `compose` job does test headers and 429 behaviour, but not
  `/tools/<id>` deep links, content-type of `.wasm/.mjs/.webmanifest`, or compression); no Dependabot/Renovate (`.github/` has only `workflows/ci.yml`); no scheduled (cron) run of
  `pip-audit`/`npm audit`, so new CVEs are only noticed on push; actions are pinned by tag (`@v4`) not SHA.
- **SBOM**: CI generates CycloneDX SBOMs (backend via `pip-audit -f cyclonedx-json`, frontend via `npm sbom`) as artifacts. CLAUDE.md prefers SPDX; also only runtime deps are covered
  (no base-image/OS packages, e.g. qpdf and Debian libs), and the SBOMs are not attached to releases.
- **Docs drift**: `docs/OPERATIONS.md` says "Only one tool (optimize-pdf) uses [the backend]; the other 46 tools run in the browser", but the registry now has 67 tools (64 browser, 3 backend), and
  the `Rate limiting` section has interleaved/misplaced lines. Update.

---

## 7. Security quick review (live site, 2026-12-12)

Headers seen on `/`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`,
CSP `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`.
- **HSTS absent** (live `curl -I` shows no `Strict-Transport-Security`). HTTP -> HTTPS redirect works (301). Docs say to add it at the host once HTTPS is stable; it is stable. Add
  `Strict-Transport-Security: max-age=31536000; includeSubDomains` (consider `preload` only after deciding on the parent domain `crasenimpharma.in`: `includeSubDomains` affects sibling subdomains of the pharma company's domain,
  so choose without it unless the owner confirms). Effort S.
- **CSP**: `style-src 'unsafe-inline'` remains (known). The built `index.html` has no inline `<style>`; there are 4 `style=` strings in TSX sources. React's `style` prop sets styles via the
  CSSOM, which CSP does not block, so `style-src 'self'` may work as is; test in Chromium/Firefox/WebKit and with the Playwright suite. Effort S-M. No `object-src 'none'`, no `connect-src` (falls back to `default-src 'self'`, fine),
  no `font-src` (default), no `manifest-src`; adding `object-src 'none'` is a free hardening. `wasm-unsafe-eval` is required by pdf.js/qcms wasm; acceptable. No `Cross-Origin-Opener-Policy`/`COEP` (only needed for SharedArrayBuffer).
  The CSP is repeated in two places in `nginx.conf` (server and `location /` because `add_header` is not inherited when a location has its own); a config-drift risk.
- **Asset and static responses**: `/assets/*` get `Cache-Control: public, immutable` with one-year max-age. Caution: live JS response shows both `Cache-Control: max-age=31536000` (from `expires 1y`) and `Cache-Control: public, immutable` as two headers; works but
  duplicates. 404 on unknown asset returns the container's HTML 404 page (`nginx`). `Permissions-Policy`/CSP are missing on `/assets/` responses (JS files do not need them; fine).
- **Cookies**: none set on `/` or API responses (no `Set-Cookie` in any header dump). Only `localStorage` keys: theme, favourites and recent tool ids.
- **CORS**: `allowed_origins` default `http://localhost:5173`, methods `GET` only. Live preflight from `Origin: https://evil.example` returns 400 `Disallowed CORS origin, method` (good). The 400 comes with the Nginx CSP appended, harmless.
  Confirm production `OPENTOOLS_ALLOWED_ORIGINS` is set to the real origin or empty (same-origin needs no CORS).
- **Error leakage**: probed 404 on `/api/v1/nonexistent` and a POST with a wrong content type: JSON envelope `{"error":{"code":"not_found",...,"request_id":...}}`, no stack trace, no paths. Good. `Server: nginx/1.18.0 (Ubuntu)` discloses
  the host proxy version (host-level `server_tokens off` missing; the container already sets it). Effort S.
- **Public API schema**: `/api/v1/openapi.json` is publicly readable (200) but `/api/v1/docs` is 404; low risk, intended? (OpenAPI describes upload routes). `/docs`, `/openapi.json` and `/.git/config` all return 200 only because of the SPA fallback (I read `/.git/config`: it is the HTML shell, not the repo's git config). Soft-404 problem only.
- **SSRF surface**: none found. No endpoint takes a URL or fetches remote content (backend dependencies are fastapi, uvicorn, pydantic, pypdf, python-multipart; frontend has no `fetch` of user URLs; CSP blocks cross-origin connects).
  `QrReader` decodes locally. No outbound calls from backend code observed in the files I read (not an exhaustive code audit).
- **Upload handling** (code review of validation/runner/qpdf wrapper, no live uploads attempted): size check, extension+MIME+magic validation, random job IDs/filenames, per-job dirs, tmpfs, non-root user (uid 10001), read-only root fs,
  `cap_drop: ALL`, `no-new-privileges`, killing of the job process on timeout, `RLIMIT_AS` on Linux, qpdf with argument list and no shell, passwords through 0600 files. Gaps: no `pids_limit`/memory cgroup (see 6), no seccomp/AppArmor profile, outbound
  network not blocked from the backend container (CLAUDE.md says "restrict worker network access by default": compose does not define an internal network with no egress; add `internal: true` network for backend, keeping only the web service on the published network - effort S, but verify the web->backend path still works).
- **Dangerous sinks in the frontend**: `dangerouslySetInnerHTML` appears only in `MarkdownPreview` (sanitised with DOMPurify 3.5.1 per package.json) and `QrGenerator` (SVG from `qrcode-generator`, generated locally). Markdown export builds an HTML file with its own meta CSP. OK.
- **Supply chain**: `pip-audit` and `npm audit --omit=dev` in CI (on push only), licence checks, pinned Python versions; frontend uses caret ranges for several deps (`react`, `pdfjs-dist`, `@cantoo/pdf-lib`, `fflate`, `react-router-dom`) while lockfile is committed - fine with `npm ci`.
  No security contact: `SECURITY.md` still says "TODO - maintainers must provide a security contact" (and no `/.well-known/security.txt`). For a public site this is a gap. Effort S.

---

## Top 20 technical gaps, ranked

Impact H/M/L; effort S (< 1 day), M (1-3 days), L (> 3 days).

| # | Gap | Impact | Evidence | Fix | Effort | Licence notes |
|---|---|---|---|---|---|---|
| 1 | JS/CSS/JSON/wasm served uncompressed on the live site | H | live `index-DZK3f6E7.js`: 344,562 B with no `Content-Encoding`, gzip would be 101,240 B | `proxy_http_version 1.1` at the host proxy and `gzip_http_version 1.0; gzip_proxied any;` in container Nginx; extend `gzip_types`; add `gzip_vary on` | S | none |
| 2 | pdf-lib (579 KB raw/252 KB gz) loaded by every tool | H | `shared-*.js` contains pdf-lib and is imported by all 66 tool chunks; JSON formatter route = 355,707 B gz | Split `tools/shared.tsx` so PDF helpers are imported only by PDF tools; add a CI bundle-size budget | S | none |
| 3 | No sitemap on live site, `robots.txt` lacks `Sitemap:`; `/sitemap.xml` returns HTML with 200 | H | live `curl` | `ARG SITE_URL` in `frontend/Dockerfile`, compose build arg, `.deploy.env` key | S | none |
| 4 | Soft 404s (any path returns 200 shell) and no `noindex` on NotFound | M | `/nope`, `/tools/xyz`, `/docs`, `/.git/config` -> 200 HTML | Valid-id map in Nginx or static `404.html`, `error_page 404`; emit `<meta name="robots" content="noindex">` in NotFound | S-M | none |
| 5 | Tool pages are empty shells for crawlers (no body text, canonical, og:image/url, twitter, JSON-LD) | H | live `/tools/merge-pdf` has 0 matches for canonical/og:image/ld+json/twitter | Extend seoPlugin: canonical, og:url, og:image, twitter card, JSON-LD `WebApplication`, plus a prerendered static "what/how/limits/privacy" block via `renderToString` | M | none (no dependency required) |
| 6 | `og:description` replacement silently fails | M | live `/tools/merge-pdf` og:description is the generic text | Put the tag on one line or use a tolerant regex; add a build-time assertion that every `dist/tools/*.html` differs from the shell | S | none |
| 7 | HSTS missing; server version disclosed | M | no `Strict-Transport-Security`; `Server: nginx/1.18.0 (Ubuntu)` | Add HSTS at host (without `includeSubDomains`/`preload` unless owner confirms), `server_tokens off` at host | S | none |
| 8 | Heavy work on the main thread, only 2 workers; cancel missing for most PDF/image tools | H | `new Worker` occurs only in `dataRunner.ts` and `regexRunner.ts`; cancel found in 12 files | Move pdf-lib ops, fflate ZIP (`zip()` async/`Zip`), hashing and image batch into module workers; add cancel afterwards | L | none new (fflate MIT, pdf-lib fork MIT) |
| 9 | No cross-browser CI (Firefox/WebKit), no axe, no Lighthouse, e2e not run against the production Nginx image | H | `ci.yml` installs chromium only; `vite preview` for e2e | Add `firefox` and `webkit` projects (Playwright Apache-2.0); `@axe-core/playwright` (axe-core is MPL-2.0: dev-only, review); Lighthouse CI (Apache-2.0) with budgets; run a smoke e2e against the compose stack | M | axe-core MPL-2.0 (dev-only; file-level copyleft, not shipped) - verify |
| 10 | No container resource limits or log rotation; backend egress not restricted | M | compose files have no `mem_limit`, `cpus`, `pids_limit`, `logging`, internal network | Add limits, `json-file` max-size, internal network for backend | S | none |
| 11 | No security contact / `security.txt`; Phase 6 external review, real-browser CSP check still open | M | `SECURITY.md` TODO; OPERATIONS "Not done" list | Enable GitHub private vulnerability reporting; serve `/.well-known/security.txt` | S | none |
| 12 | No dependency-update automation or scheduled audits | M | `.github` contains only `ci.yml` | Dependabot (GitHub service) or Renovate (self-hosted Renovate is AGPL-3.0: use the GitHub app, do not bundle) + weekly `schedule:` workflow for `pip-audit`/`npm audit`; pin actions by SHA | S | check licences of any added tool |
| 13 | `style-src 'unsafe-inline'` and CSP duplicated in two Nginx blocks | M | `nginx.conf` | Try `style-src 'self'`, add `object-src 'none'`; define CSP once through an `include` snippet | S-M | none |
| 14 | Platform features missing: paste-from-clipboard, send result to another tool, remembered settings, shareable settings URLs | M | no `paste` handler; `useSearchParams` only in Home | Add a shared `useFilesFromPaste`; "Open result in..." chain via in-memory handoff (no storage of content); persist non-sensitive options in localStorage and URL fragment | M | none |
| 15 | Static caching of `/pdfjs/*` and `favicon.svg` is `no-cache`; `Cache-Control` duplicated on assets; wasm/cmaps uncompressed | M | live headers | Long max-age for `/pdfjs/`, version the path, add types to gzip | S | pdf.js Apache-2.0 notices already shipped |
| 16 | PWA/offline absent; manifest `display: browser`, no PNG/maskable icons; `.webmanifest` served as octet-stream | M | `manifest.webmanifest`, live content-type | Add icons, `display: standalone`, hand-written service worker precaching browser-only tools (after #1, #2) | M | Workbox MIT / vite-plugin-pwa MIT if used - verify |
| 17 | Runtime memory/time limits are static caps, not measured; large-file behaviour unknown | M | `LIMITS` 100 MB/file; not measured | Measurement pass with Chrome heap and `performance.measure` on 10/50/100 MB PDFs and 20/50/100 MP images; publish measured table; optional `navigator.deviceMemory`-aware warnings | M | none |
| 18 | i18n absent; registry text lives in Python | M (growth) | English only | Catalog extraction, locale routes + hreflang, per-locale prerender | L | i18next/react-i18next MIT, Lingui MIT, FormatJS BSD-3-Clause - verify versions |
| 19 | No error reporting, no uptime monitoring | M | none present | "Copy diagnostics" button first; external health pinger/Uptime Kuma (MIT); optional same-origin sink | S-M | GlitchTip MIT (verify); Sentry self-hosted is FSL, avoid |
| 20 | Duplicate security headers on API; unused 1.27 MB `.mjs` in image; docs drift (tool counts), SBOM limited to runtime deps, CycloneDX not SPDX | L | live API headers show two CSPs; `dist/assets/pdf.worker.min-CIqJB0yW.mjs` unreferenced | Clean up headers; exclude the unused worker; update docs; add `syft`/SPDX for images (Apache-2.0) | S | verify tool licences |

## Quick wins under a day (do in this order)
1. Compression: `proxy_http_version 1.1` in `deploy/host-nginx.opentools.conf.example` and the live host; `gzip_http_version 1.0`, `gzip_proxied any`, `gzip_vary on`, wider `gzip_types`, `gzip_min_length 256` (#1, #15).
2. `ARG SITE_URL` through Dockerfile/compose/deploy.sh; fix og:description regex; assertion test (#3, #6).
3. HSTS and `server_tokens off` on the host; `object-src 'none'`; `types { application/manifest+json webmanifest; }` (#7, #13, #16 partial).
4. Compose: `mem_limit`, `pids_limit`, `cpus`, log rotation, internal backend network (#10).
5. `/.well-known/security.txt` + GitHub private reporting enabled + update `SECURITY.md` (#11).
6. Dependabot config + scheduled audit workflow (#12).
7. Split `shared.tsx` and add a bundle-budget check to CI (#2).
8. Soft-404 handling for unknown tool ids and a `noindex` NotFound (#4).

## Recommended order
1. Week 1: quick wins 1-8 (all S), then re-measure the live site (headers, bytes) and store the numbers in `docs/PROJECT_STATUS.md`.
2. Week 2: SEO body prerender and structured data (#5), CI browsers/axe/Lighthouse (#9), caching of `/pdfjs/` (#15).
3. Weeks 3-4: Web Worker migration for PDF/zip/image/hash (#8) together with the measurement pass (#17); then platform features (#14).
4. After that: offline/PWA (#16), error-report button and monitoring (#19), then i18n (#18) once SEO prerender exists, since i18n multiplies prerender work.

Licence notes: all package licences in this document marked "verify" come from memory of upstream projects, not from a licence review done in this audit; per CLAUDE.md section 6, run the licence check and review transitive
dependencies before adopting any of them.

## Status (platform engineer, 2026-12-12)
Done in the repository (not yet deployed; nginx and Docker could not be run on the development machine):
1. Compression: `gzip_http_version 1.0`, `gzip_proxied any`, `gzip_vary on`, `gzip_min_length 256`, wider `gzip_types`; host template and OPERATIONS.md get `proxy_http_version 1.1` (owner must apply it to the live host block). `.webmanifest` type added to the existing `types` block; `/pdfjs/*` and `/favicon.svg` cached for a day; duplicate `Cache-Control` on `/assets/` removed.
2. Sitemap and robots generated at build time from the router and `tools.json` with `SITE_URL` (Dockerfile ARG, compose build arg, `deploy.sh` from `DEPLOY_DOMAIN`). No `SITE_URL`: no sitemap and no `Sitemap:` line.
3. Per-route static head and noscript (`frontend/scripts/seo.ts`, tested), og:description fixed, descriptions cut at a word boundary.
4. Real 404s (`try_files ... =404`, `error_page 404 /404.html`, noindex shell); CI smoke checks added.
5. pdf-lib no longer loaded by non-PDF tools (dynamic import in `shared.tsx`); bundle budget script in CI.
6. Compose memory, swap, pids, CPU limits and log rotation (not load-tested).
7. Finding 1.2 item 6 is WRONG: `pdf.worker.min-*.mjs` (1.27 MB) is the pdf.js worker. The 443 KB `pdf.worker.min-*.js` chunk is the pdf.js library and exports the worker URL string `/assets/pdf.worker.min-CIqJB0yW.mjs`, which `render.ts` and `pdfjsDoc.ts` assign to `GlobalWorkerOptions.workerSrc`; it is loaded as a module worker. Do not delete it.
Still open: SECURITY.md contact, HSTS and `server_tokens off` at the host (exact lines in OPERATIONS.md), brotli, workers for heavy tasks, PWA, i18n.
