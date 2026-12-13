# Technology comparison

For each major choice: what we use, at least two alternatives, and why ours fits OpenTools. Only categories that exist in
the codebase are included. **Database, ORM, authentication, background queue and OCR are not part of the product today** (see
the last section).

Tags: **[Documented]** reason recorded in the repo; **[Assessment]** my engineering assessment, not a recorded decision.
Pros and cons are specific to OpenTools' promises: files stay on the device where possible, no accounts, no paid services,
permissive licences, a small shared server (2 CPU cores, 3.7 GB RAM).

## 1. Backend and API

| Requirement | Selected | Alternative | Advantages of selected | Disadvantages | Why selected |
| --- | --- | --- | --- | --- | --- |
| Web framework | FastAPI 0.167.0 | Flask; Django REST; Litestar | Typed validation, generated OpenAPI used to produce frontend types, async | 0.x version; body read into memory so concurrency is capped by hand | [Documented] named in `CLAUDE.md`; [Assessment] the generated schema keeps frontend and backend in sync |
| Validation and settings | Pydantic 2.14.4, pydantic-settings 2.16.4 | `attrs` + `cattrs`; `dataclasses` + hand checks | One model feeds validation, docs and the exported tool list; typos in env settings fail at start-up | Native core wheel | [Documented] in `CLAUDE.md` |
| App server | Uvicorn 0.56.0 | Hypercorn; Gunicorn with workers | Simple, one process per container | No `uvloop`/`httptools` extras installed; one process only | [Assessment] three low-volume endpoints; scale is limited by the job semaphore, not the server |
| HTTP rate limiting | In-repo ASGI middleware | `slowapi`; limits at Nginx only | Per-client, per-file lockouts and a private-network proxy trust list in one place | In-memory state is per process and resets on restart | [Assessment] the unlock lockout rules need custom counters; CI also asserts a 429 from the real Nginx |
| Multipart parsing | python-multipart 0.0.34 | hand parsing; base64 in JSON | Narrow API, no dependencies | Apache-2.0 notice duty | [Documented] added for password tools |

## 2. PDF

| Requirement | Selected | Alternative | Advantages of selected | Disadvantages | Why selected |
| --- | --- | --- | --- | --- | --- |
| Edit and write PDFs in the browser | @cantoo/pdf-lib 2.11.1 | upstream pdf-lib; jsPDF; PDFium wasm | Edits existing files, MIT, form API, runs locally | Cannot render or open AES-256 files; forms flatten has gaps; main-thread work | [Documented] maintained fork, upstream stale since 2022 |
| Render and read PDFs in the browser | pdfjs-dist 6.5.438 | PDFium wasm; browser viewer in an iframe; mupdf.js | Apache-2.0, controllable, used as geometry test oracle | Large assets; memory pressure on huge files | [Documented] listed as the browser candidate in `CLAUDE.md` |
| Server-side structural optimise | pypdf 7.3.1 | qpdf; pikepdf; Ghostscript (AGPL) | Pure Python, BSD-3 | Does not recompress images; no AES without `cryptography` | [Documented] candidate in `CLAUDE.md`; [Assessment] qpdf could replace it later |
| Encryption and decryption | qpdf (binary) | pypdf + `cryptography`; pikepdf; PyMuPDF (AGPL) | Handles AES-256/128 and RC4 inputs; own integrity check | Version depends on Debian; unverified in image | [Documented] pypdf cannot write AES without the optional package |
| Embedding fonts | @cantoo/fontkit + Noto Sans | built-in PDF fonts only; other font families | Latin, Greek, Cyrillic, Vietnamese; subsets; OFL-1.1 | No CJK or complex scripts; ships `OFL.txt` | [Documented] owner approved Noto Sans |
| ZIP creation | fflate 0.8.4 | JSZip; zip.js; `CompressionStream` | Tiny, no dependencies, streaming reader | `zipSync` blocks the thread | [Assessment] already in the tree through other packages |
| OCR | none today | tesseract.js; PaddleOCR (server) | n/a | n/a | Deferred: `docs/DEPENDENCIES.md` marks PaddleOCR "deferred" because model weights need a separate licence audit and accuracy must be measured |

## 3. Images

| Requirement | Selected | Alternative | Advantages of selected | Disadvantages | Why selected |
| --- | --- | --- | --- | --- | --- |
| Decode, resize, encode | Browser `createImageBitmap` + Canvas | Pillow on the server; `sharp`; wasm codecs (squoosh) | No upload, no dependency, no licence work | Only formats the browser can encode (JPEG, PNG, WebP); no GIF, BMP, TIFF, AVIF or HEIC output | [Documented] "browser-first" in `CLAUDE.md`; Pillow was listed as a candidate but not adopted ("Phase 3 is browser-only") |
| Strip EXIF and other metadata | In-repo byte-level code | `piexifjs`; re-encode through canvas | Pixels stay byte-identical; ICC profile kept; rotation flag kept optionally | More code to own and test | [Assessment] canvas re-encoding changes pixels and quality |
| Favicon / ICO | In-repo writer | `png-to-ico` | No dependency | Fixed feature set | [Assessment] a small, well-specified format |

## 4. Data, text and developer tools

| Requirement | Selected | Alternative | Advantages of selected | Disadvantages | Why selected |
| --- | --- | --- | --- | --- | --- |
| Read `.xlsx` | read-excel-file 9.3.26 | SheetJS; ExcelJS; openpyxl (server) | MIT, small tree, runs in a worker, no upload | Cell values and basic formatting only | [Documented] clean licence tree |
| Write `.xlsx` | write-excel-file 4.1.1 | ExcelJS; SheetJS | MIT, one dependency (fflate) | Held below newer releases that have advisories; known string defect worked around | [Documented] audit-clean pin |
| CSV | In-repo parser | PapaParse | Exact control over quoting, header warnings, safe keys | We own the bugs | [Assessment] a `__proto__` header bug was found and fixed by our own tests |
| YAML / TOML | yaml 2.9.1, smol-toml 1.9.1 | js-yaml; `@iarna/toml` | No dependencies; refuses unrepresentable integers | YAML 1.2 vs 1.1 differences | [Assessment] |
| Markdown + sanitising | marked 18.4.1 + DOMPurify 3.5.1 | markdown-it; remark/rehype; sanitize-html | Dependency-free parser; a widely reviewed sanitiser with an allowlist | Two packages; dual-licensed DOMPurify | [Documented] Apache-2.0 election recorded |
| Cron | cron-parser 5.10.7 + cronstrue 3.67.0 | croner; own parser | Time-zone aware runs; readable text | Half-hour DST zones return fewer runs; cronstrue about 129 kB chunk | [Documented] chosen after `croniter` oracle failed on DST |
| QR | qrcode-generator 2.0.4, jsqr 1.4.0 | `qrcode` npm; ZXing; `BarcodeDetector` | Dependency-free, browser-side | jsqr unmaintained since 2019 | [Assessment]; `CLAUDE.md` lists Python `qrcode` as a candidate but the shipped tool is client-side |
| Hashing, HMAC, random | WebCrypto, `crypto.getRandomValues` | `crypto-js`; `js-sha256` | Native, fast, audited | Needs a secure context (https or localhost); no MD5 | [Assessment] MD5 is deliberately not offered |
| Time zones | `Intl.DateTimeFormat` | luxon; moment-timezone | No dependency; always current zone data | Browser-dependent data | [Assessment] cross-checked against Python `zoneinfo` in tests (350 cases recorded in repo docs) |
| Text diff | In-repo Myers | `diff`; `jsdiff`; `diff-match-patch` | No dependency; minimality checked against GNU `diff --minimal` | We own it; 2,000-line cap | [Assessment] |

## 5. Frontend platform

| Requirement | Selected | Alternative | Advantages of selected | Disadvantages | Why selected |
| --- | --- | --- | --- | --- | --- |
| UI | React 19.3.1 | Svelte; SolidJS; Preact | Ecosystem, Testing Library, team fit | Larger runtime | [Documented] |
| Routing | react-router-dom 7.18.7 | TanStack Router; wouter | Mature, lazy routes | Used only in declarative mode | [Assessment] |
| Build | Vite 8.4.2 | webpack; Parcel; esbuild | Fast; worker and `?url` support; plugin hook for SEO pages | Image build skips `tsc` | [Documented] |
| Styling | Tailwind CSS 4.3.5 | CSS Modules; styled-components | No bespoke CSS to maintain | Long class lists | [Documented] |
| Language | TypeScript 5.9.3 (strict) | JavaScript + JSDoc | Types generated from the backend schema | Held below 7 for tool compatibility | [Documented] |
| SPA SEO | In-repo Vite plugin writing one HTML file per route | Next.js; Astro; prerender services | Static files only; no Node server | Every real route needs a generated page (CI checks) | [Assessment] |
| Main-thread offload | Web Workers (spreadsheets, regex) and pdf.js worker | Comlink; all work on main thread | No library | PDF, image, hash and ZIP work still run on the main thread; large inputs can freeze a tab | [Assessment]; a known gap recorded in `docs/TECH_AUDIT.md` |

## 6. Testing, quality and delivery

| Requirement | Selected | Alternative | Advantages of selected | Disadvantages | Why selected |
| --- | --- | --- | --- | --- | --- |
| Frontend unit tests | Vitest 5.1.2 + jsdom | Jest | Same config as Vite | jsdom is not a real browser | [Documented] |
| End-to-end tests | Playwright 1.66.0 (Desktop Chrome and Pixel 7) | Cypress; Selenium | Multi-project, real downloads | Chromium only | [Documented] |
| Backend tests | pytest 9.2.0 + httpx 0.29.0 | unittest | Fixtures; FastAPI test client | Real-qpdf tests skipped when qpdf is absent locally (CI installs it) | [Documented] |
| Python lint, format, types | Ruff 0.17.7, mypy 2.4.1 (strict) | flake8 + black + isort; pyright | One fast tool; strict typing with Pydantic plugin | mypy is slower | [Documented] |
| Vulnerability and licence gates | pip-audit, `npm audit`, in-repo licence scripts | Snyk; FOSSA | Free, offline-friendly, CI-run | Metadata only, not a legal review | [Documented] |
| Reverse proxy | Nginx (unprivileged image) | Caddy; Traefik | Fine control of headers, limits and compression | Config is hand-written | [Documented] |
| Packaging | Docker Compose | Kubernetes; bare systemd | Simple on one host | Not a full sandbox | [Documented] "No Kubernetes for the initial release" |
| Logging | stdlib `logging` | structlog; Sentry | No dependency; secrets never logged by policy | No structured logs or error tracking | [Assessment] |

## 7. Categories deliberately absent

- **Database and ORM:** none. State is short-lived temp files; browser state is `localStorage` with tool ids only [Documented in `CLAUDE.md`].
- **Authentication and accounts:** none; "basic utilities do not require sign-in" [Documented].
- **Background queue (Celery, Redis, RQ):** none. A spawned process with a timeout, an `asyncio.Semaphore` and a cleanup task are enough for three tools [Documented in `docs/ARCHITECTURE.md` as "in-process execution"].
- **OCR and AI models:** none shipped; deferred pending licence audit and measured accuracy.
- **Analytics and monitoring:** none in the code.
