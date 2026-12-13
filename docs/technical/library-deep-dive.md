# Library deep dive

Each entry answers the same questions in the context of OpenTools: what it is, why we need it, why this one, strengths,
limits, alternatives, fit, and what changes if it is replaced. Versions are installed versions. Reasons are tagged:

- **[Documented]** written in `CLAUDE.md`, `docs/DEPENDENCIES.md` or another repo document.
- **[Assessment]** my engineering assessment from reading the code. Not a recorded historical decision.

Performance numbers come only from measurements already recorded in the repo; where there is none, I say so.

---

## A. Backend

### FastAPI 0.167.0 (MIT) with Starlette 1.10.0 and Uvicorn 0.56.0

1. **What:** an ASGI web framework (FastAPI) on top of Starlette, served by Uvicorn. It maps Python functions to HTTP routes and
   generates an OpenAPI schema.
2. **Why OpenTools needs it:** three tools need a server (`optimize-pdf`, `protect-pdf`, `unlock-pdf`), plus `/api/v1/tools`
   and `/api/v1/health`.
3. **Why this one:** `CLAUDE.md` names FastAPI and Pydantic as the backend stack [Documented]. [Assessment] the OpenAPI
   schema is exported to `backend/openapi.json` and turned into `frontend/src/api/schema.d.ts`, so the frontend client types
   cannot drift from the backend; CI fails if the files are stale.
4. **Strengths here:** typed request and response models; `asyncio.to_thread` keeps blocking PDF work off the event loop
   (`api/pdf_routes.py`); pure ASGI middleware is easy to write (`core/headers.py`, `core/ratelimit.py`).
5. **Limits:** the upload body is read into memory before processing (size capped by `OPENTOOLS_MAX_UPLOAD_MB`, default 50),
   so concurrency has to be limited by hand (`asyncio.Semaphore`, `max_concurrent_jobs`). Uvicorn here is the plain package
   (no `uvloop` or `httptools` extras), which is fine for three low-volume endpoints. FastAPI is still on a 0.x version number, so exact pinning (as in `requirements.txt`) is how we manage change.
6. **Alternatives:** Flask, Django REST framework, Litestar, aiohttp.
7. **Comparison:** Flask has no built-in schema or typed validation, so we would hand-write what Pydantic gives us. Django is
   heavy for three endpoints and brings an ORM we do not use. Litestar is comparable but has a smaller ecosystem.
8. **Why a better fit:** the app needs validation, a machine-readable contract for the generated TypeScript types, and
   async I/O around subprocess work. FastAPI delivers all three with the least code.
9. **Considerations:** security headers, rate limiting, lockouts and request IDs are in-repo middleware, not libraries
   (`backend/app/core`). Licensing is permissive. Maintenance is active (the pins are recent).
10. **If replaced:** routes, middleware and tests are written against Starlette types, so a move to plain Starlette is
    cheap (days); a move to Flask or Django means rewriting validation, error envelopes and OpenAPI generation.

### Pydantic 2.14.4 and pydantic-settings 2.16.4 (MIT)

1. **What:** data validation by type hints; settings loaded from environment variables.
2. **Why needed:** the tool registry models (`registry/models.py`), error envelope (`core/errors.py`) and every operator-tunable
   limit (`core/config.py`, class `Settings`, prefix `OPENTOOLS_`) are Pydantic.
3. **Why this one:** named in `CLAUDE.md` [Documented]; FastAPI is built on it.
4. **Strengths here:** a mistyped `OPENTOOLS_TRUSTED_PROXIES` fails at startup instead of being silently ignored
   (`Settings._valid_proxies`). The same registry models feed the generated `tools.json`.
5. **Limits:** v2 uses a compiled core (`pydantic-core`, a native wheel), so installs depend on a wheel being available for the platform.
6. **Alternatives:** `dataclasses` plus manual validation, `attrs` + `cattrs`, `environs`, `dynaconf`.
7. **Comparison:** those need extra glue to integrate with FastAPI's OpenAPI generation.
8. **Why better:** zero integration cost with FastAPI and one model definition used for validation, docs and export.
9. **Considerations:** mypy runs in strict mode with the Pydantic plugin (`backend/pyproject.toml`).
10. **If replaced:** very costly; FastAPI assumes it.

### pypdf 7.3.1 (BSD-3-Clause)

1. **What:** a pure-Python PDF library.
2. **Why needed:** the only runtime use is `optimize-pdf` (`app/tools/pdf/optimize.py`): `PdfWriter(clone_from=reader)`,
   `compress_content_streams()`, `compress_identical_objects(...)`. It is also a test oracle for PDF output in several scripts.
3. **Why this one:** listed as a candidate in `CLAUDE.md` (BSD-3-Clause) [Documented]. [Assessment] pure Python means no native
   wheel and a simple image.
4. **Strengths here:** the worker runs in a spawned process with `RLIMIT_AS` on Linux, so a hostile file cannot take the
   API process down.
5. **Limits:** it never recompresses images, so image-heavy PDFs shrink little (the tool says so). AES support needs the
   optional `cryptography` package, which is deliberately not installed, so encrypted files are reported as encrypted
   [Documented]. Pure Python is slower than a native tool on large files (not measured here).
6. **Alternatives:** qpdf (already in the image), pikepdf (wraps qpdf; MPL-2.0), pypdfium2, PyMuPDF (AGPL, excluded), Ghostscript (AGPL, excluded).
7. **Comparison:** qpdf can also rewrite a PDF structurally and is already a dependency, so it is the natural replacement.
   pikepdf would add a native Python wrapper and an MPL-2.0 licence to review.
8. **Why better for now:** it is working, tested, and keeps the optimize path free of a second subprocess.
9. **Considerations:** security of parsing untrusted PDFs is why it runs in an isolated process with a timeout.
10. **If replaced by qpdf:** remove one Python dependency; rewrite `optimize.py` and its tests; re-measure size results because the
    output will differ. Not urgent.

### qpdf (Debian package, command-line binary)

1. **What:** a C++ tool for structural PDF transformation and encryption.
2. **Why needed:** AES-256 encryption and decryption for `protect-pdf` and `unlock-pdf`, plus an integrity re-check of its own output.
3. **Why this one:** [Documented] pypdf cannot write AES without `cryptography`, which stays out of the runtime image; upstream qpdf is Apache-2.0 and was on the candidate list.
4. **Strengths here:** battle-tested handling of encryption variants (AES-256, AES-128, RC4 inputs); the password goes through a restricted temporary file rather than the command line (`app/tools/qpdf.py`, `pdf/lock.py`).
5. **Limits:** it is an external binary: the version depends on the Debian package and was **not verified** in the built image; behaviour on real qpdf was first exercised on the server, because Docker and qpdf are not installed on the dev machine. Owner-only PDFs are opened and re-saved without restrictions.
6. **Alternatives:** pikepdf, `cryptography` + pypdf, pdf-lib (cannot decrypt AES-256 reliably), PyMuPDF (AGPL, excluded).
7. **Comparison:** pikepdf links the same C++ library but adds a wheel and MPL-2.0; `cryptography` + pypdf would add a native crypto dependency to the runtime image and still need qpdf-level coverage of encryption variants.
8. **Why better:** one dependable tool, called with an argument list (no shell), minimal environment, hard timeout and memory limit.
9. **Considerations:** the package version is not pinned, so builds are not byte-reproducible. Password handling is the main security surface (never logged, never in argv).
10. **If replaced:** the wrapper `Qpdf.run` is the only call site; the test suite uses a fake qpdf, so a swap needs real-binary tests re-run.

### python-multipart 0.0.34 (Apache-2.0)

1. **What:** a streaming `multipart/form-data` parser.
2. **Why needed:** passwords must travel in the request body, not the URL. `app/tools/pdf/form.py` uses `MultipartParser` and `parse_options_header`.
3. **Why this one:** [Documented] added for protect and unlock; also the parser Starlette uses.
4. **Strengths:** small, no dependencies of its own; the body is already read under the size limit, so nothing is spooled to disk outside the job directory.
5. **Limits:** parsing untrusted multipart is a historic source of denial-of-service bugs; the size cap and field limits matter.
6. **Alternatives:** hand-parsing (risky), `email.parser`, a JSON-with-base64 body.
7. **Comparison:** base64 JSON inflates bodies by about a third and still needs size handling; hand parsing is error-prone.
8. **Why better:** a maintained parser with a narrow API.
9. **Considerations:** Apache-2.0 notice duty.
10. **If replaced:** one file (`form.py`).

---

## B. Frontend platform

### React 19.3.1 and React DOM (MIT), React Router 7.18.7 (MIT)

1. **What:** the UI library and client-side router.
2. **Why needed:** 86 tool pages share layout, drag-and-drop, results and next-step components.
3. **Why:** React with TypeScript is the stack in `CLAUDE.md` [Documented].
4. **Strengths here:** `React.lazy` per tool (`src/tools/index.ts`) keeps each tool in its own chunk. The Home entry is about 107 KB gzipped (bundle budget script, `scripts/check-bundle-budget.mjs`), and heavy libraries such as pdf-lib, pdf.js and fontkit load only on the tools that use them.
5. **Limits:** a single-page app needs build-time work for SEO; this repo generates one HTML file per route (`scripts/seo.ts`). Heavy page rendering in the editor runs on the main thread.
6. **Alternatives:** Next.js or Astro (server rendering or static generation), Preact, Svelte, SolidJS.
7. **Comparison:** Next.js would add a Node server runtime to a deployment that is otherwise static files plus one Python service. Astro would suit content pages but the tools are highly interactive. Svelte or Solid would be lighter but have a smaller ecosystem for accessible components.
8. **Why better:** [Assessment] the team and test tooling (Testing Library, Playwright) already fit React; static hosting is simple.
9. **Considerations:** React Router is used in declarative mode (`<Routes>`/`<Route>`), not as a framework.
10. **If replaced:** a rewrite of 110 component files; not recommended.

### Vite 8.4.2, Tailwind CSS 4.3.5, TypeScript 5.9.3

1. **What:** bundler and dev server; utility-first CSS; static type checker.
2. **Why needed:** build, code-splitting, the SEO plugin (`vite.config.ts`, `seoPlugin`), styling, strict types.
3. **Why:** named in `CLAUDE.md` [Documented]; TypeScript is held below 7 because typescript-eslint and openapi-typescript peer ranges reject it [Documented].
4. **Strengths:** worker support (`new Worker(new URL(...))`) and `?url` assets for the pdf.js worker; the production image builds with `build:image` (Vite only) because the type-check dominated build time on the small server [Documented in `frontend/Dockerfile` comment]; CI still runs `tsc`.
5. **Limits:** skipping `tsc` in the image means type errors are caught only by CI.
6. **Alternatives:** webpack, Parcel, esbuild alone; CSS Modules or plain CSS instead of Tailwind.
7. **Comparison:** webpack is slower to configure for this size; Tailwind trades verbose class names for no custom CSS to maintain.
8. **Why better:** [Assessment] fastest feedback loop on a 2-core server and in CI.
9. **Considerations:** all MIT/Apache-2.0; none ships to users.
10. **If replaced:** Vite-specific code is the SEO plugin and `?url` imports; moderate.

---

## C. PDF in the browser

### @cantoo/pdf-lib 2.11.1 (MIT)

1. **What:** creates and modifies PDFs in JavaScript (page copy, rotate, draw text and images, forms, metadata, embedding fonts).
2. **Why needed:** merge, split, rotate, reorder, delete, crop, watermark, page numbers, metadata, images-to-PDF, organize, fill form, edit and sign all write PDFs without a server. 44 source files import it.
3. **Why this one:** [Documented] it is the maintained fork of pdf-lib; upstream 1.17.1 has had no release since 2022.
4. **Strengths here:** runs entirely in the browser, so files never leave the device; form API covers text, checkbox, radio, dropdown and list fields.
5. **Limits:** it appends content without isolating the page's existing graphics state and its form flatten can silently drop a widget, so the editor writes its own flatten and tests both [from `docs/PDF_FORMS_ANNOTATE_PLAN.md`]. It cannot read AES-256 encrypted files, so encrypted PDFs are rejected. It cannot render pages. Large files are processed on the main thread.
6. **Alternatives:** upstream pdf-lib, pdfkit (creation only), jsPDF, PDFium via WebAssembly, `pdf-lib` forks, server-side pypdf/qpdf.
7. **Comparison:** pdfkit and jsPDF create new PDFs and do not edit existing ones. A PDFium WebAssembly build would render and edit but adds a large binary and a licence review of PDFium notices. Server-side editing would break the "files stay on your device" promise.
8. **Why better:** the only maintained, permissively licensed JavaScript library that edits existing PDFs.
9. **Considerations:** a fork has a smaller maintainer base than a major project; pinned with a caret range, locked by `package-lock.json`.
10. **If replaced:** very costly (44 files and the geometry and export tests).

### pdfjs-dist 6.5.438 (Apache-2.0)

1. **What:** Mozilla's PDF renderer and text extractor.
2. **Why needed:** thumbnails (`thumbs.ts`), page rendering for PDF-to-images (`render.ts`), the editor's page view, text extraction and the text-style picker.
3. **Why:** [Documented] listed in `CLAUDE.md` as the browser rendering candidate.
4. **Strengths:** widely deployed and accurate; the worker, cmaps, standard fonts and wasm are copied to our own origin (`scripts/copy-pdfjs-assets.mjs`), so nothing loads from a CDN.
5. **Limits:** memory grows under heavy random scrolling of very large files (one 1,000-jump test on a 500-page file crashed the tab; recorded in the repo docs); bundled font and ICC data licences were not individually reviewed.
6. **Alternatives:** PDFium WebAssembly (pdfium-wasm), `<iframe>` or `<embed>` with the browser viewer, mupdf.js (AGPL, excluded).
7. **Comparison:** the browser's built-in viewer cannot be controlled for page placement and form overlays; mupdf is AGPL.
8. **Why better:** Apache-2.0, controllable API, and also used as an independent oracle in the geometry tests.
9. **Considerations:** the worker and wasm need `worker-src 'self' blob:` and `'wasm-unsafe-eval'` in the Content Security Policy (`frontend/nginx/nginx.conf`).
10. **If replaced:** rendering, thumbnails, extraction and the editor view; high cost.

### @cantoo/fontkit 2.0.12 (MIT) with Noto Sans 5.3.1 (OFL-1.1, dev-only package)

1. **What:** a font parser and subsetter that pdf-lib needs to embed a TrueType or OpenType font; Noto Sans is the font.
2. **Why needed:** the built-in PDF fonts cover Western European text only. Edit PDF and Fill PDF form need Latin, Latin-Extended, Cyrillic, Greek and Vietnamese.
3. **Why:** [Documented] pdf-lib's own docs require a fontkit; the owner approved Noto Sans (OFL-1.1) for this use.
4. **Strengths:** subsetting keeps output small; loaded lazily; fonts are served from our own origin and checked by SHA-256 against `font-manifest.json`.
5. **Limits:** no CJK or complex-script shaping (Hindi, Arabic, Hebrew, Thai) in this version; a character the font lacks is refused by name. `brotli` and `dfa` ship no licence file.
6. **Alternatives:** system fonts (not embeddable reliably), Roboto or Open Sans, bundling per-script fonts.
7. **Comparison:** Noto covers many scripts under one licence family; per-script CJK packages are 52 to 84 MB each (from the plan).
8. **Why better:** broadest coverage within a size the browser can load.
9. **Considerations:** OFL-1.1 requires shipping `OFL.txt` (served at `/fonts/noto-sans/OFL.txt`). Not legal advice.
10. **If replaced:** change `fontService.ts` and the manifest; low to moderate.

### fflate 0.8.4 (MIT)

1. **What:** fast ZIP and deflate in pure JavaScript.
2. **Why needed:** ZIP outputs (split, pdf-to-images, batch images), reading the spreadsheet ZIP container safely (`zipGuard.ts`), and re-packing written spreadsheets.
3. **Why:** [Assessment] small, no dependencies, synchronous and streaming APIs; it is already a transitive dependency of `read-excel-file`, `write-excel-file` and pdf-lib.
4. **Limits:** synchronous `zipSync` blocks the thread on large outputs.
5. **Alternatives:** JSZip, zip.js, the native `CompressionStream`.
6. **Comparison:** JSZip is larger and also MIT/GPL-dual (check before use); `CompressionStream` handles single streams, not ZIP archives.
7. **If replaced:** low (`lib/zip.ts` plus a few call sites), but the spreadsheet code uses its streaming `Unzip`.

---

## D. Spreadsheets and data formats

### read-excel-file 9.3.26 and write-excel-file 4.1.1 (MIT)

1. **What:** read and write `.xlsx` in the browser.
2. **Why needed:** eight spreadsheet tools, run inside a Web Worker (`lib/data/data.worker.ts`).
3. **Why these:** [Documented] both are small and have clean licence trees; `write-excel-file` is deliberately held at 4.1.1 because newer versions pull `archiver-node` with open advisories. A prototype-name string defect in 4.1.1 is worked around (`docs/TOOLS_DATA.md`).
4. **Strengths:** no formula engine or native code; the built worker chunk was scanned for `eval` and Node-only imports [Documented].
5. **Limits:** they read and write cell values and basic formatting, not the full Excel feature set (macros, charts, pivot tables). Large files are bounded by `lib/data/limits.ts`.
6. **Alternatives:** SheetJS (`xlsx`; the npm package is stale and the maintained build uses a non-npm licence and distribution), ExcelJS (heavier, larger tree), server-side openpyxl/pandas.
7. **Comparison:** SheetJS's distribution and licensing situation needs separate legal review; ExcelJS is larger. Server-side Python would require uploading spreadsheets.
8. **If replaced:** the two files `xlsxRead.ts` and `xlsxWrite.ts`, plus fixtures.

### yaml 2.9.1 (ISC) and smol-toml 1.9.1 (BSD-3-Clause)

1. **What:** YAML and TOML parsers and writers.
2. **Why:** `data-format-converter` (`lib/convert/formats.ts`).
3. **Why these:** [Assessment] no dependencies, and `smol-toml` refuses integers it cannot represent exactly [Documented], which prevents silent data corruption. Results were cross-checked against Python in `scripts/verify_formats_with_python.py`.
4. **Limits:** `yaml` follows YAML 1.2 by default; PyYAML reads 1.1, so values like `yes` can be read differently by the two (a known YAML interoperability trap; I did not check how the tool reports it).
5. **Alternatives:** `js-yaml`, `@iarna/toml`, `toml`.
6. **If replaced:** one file.

### marked 18.4.1 (MIT) with DOMPurify 3.5.1 (`MPL-2.0 OR Apache-2.0`, Apache-2.0 elected)

1. **What:** Markdown to HTML, then HTML sanitising.
2. **Why:** `markdown-preview` renders untrusted text into the page. Parsing alone is not safe; DOMPurify removes scripts, event handlers, SVG and MathML, forms, styles, remote images and unsafe URL schemes (allowlist in `lib/dev/markdown.ts`).
3. **Why these:** [Documented] marked is dependency-free; DOMPurify is the widely reviewed sanitiser, and the owner elected Apache-2.0.
4. **Limits:** output was compared with Python `markdown-it-py` as a reference, so small CommonMark differences may remain; GFM is enabled.
5. **Alternatives:** `markdown-it`, `remark`/`rehype`, `sanitize-html`.
6. **If replaced:** one file; keep the sanitiser regardless.

### cron-parser 5.10.7 and cronstrue 3.67.0 (MIT)

1. **What:** next-run calculation in a chosen IANA time zone; English description of a cron expression.
2. **Why:** `cron-explainer` (`lib/dev/cron.ts`).
3. **Why:** [Documented] they fit the needs; the committed fixtures come from a stdlib brute-force reference after `croniter` proved wrong across daylight-saving changes.
4. **Limits:** `cron-parser` returns fewer runs across half-hour DST zones such as Australia/Lord_Howe (the tool says so); `cronstrue` adds about 129 kB to that tool's chunk (measured).
5. **Alternatives:** `croner`, `cron-schedule`, writing our own parser.
6. **If replaced:** one file plus fixtures.

### qrcode-generator 2.0.4 (MIT) and jsqr 1.4.0 (Apache-2.0)

1. **What:** QR code encoding to a module matrix; QR decoding from pixels.
2. **Why:** `qr-generator` and `qr-reader` (`lib/qr/qr.ts`). The QR SVG is built from a boolean matrix, never from user text.
3. **Why:** [Assessment] both have no dependencies and run in the browser. `CLAUDE.md` lists the Python `qrcode` package as a candidate, but the shipped implementation is client-side, so that candidate was not used.
4. **Limits:** jsqr was last released in 2019 and is unmaintained; `qrcode-generator` ships no licence file.
5. **Alternatives:** `qrcode` (npm), `qr-code-styling`, the browser `BarcodeDetector` API (not available everywhere), ZXing.
6. **If replaced:** one file (`qr.ts`).

---

## E. In-repo code that replaces libraries (important to know)

The largest design choice in the codebase is how much is written in-house. These are not libraries, but an interview will ask about them.

| Area | In-repo code | Why not a library [Assessment] |
| --- | --- | --- |
| Text diff | `lib/dev/diff.ts` (Myers O(ND), 214 lines); a minimality check against GNU `diff --minimal` is in `scripts/verify_diff_with_gnudiff.py` | Small, well-defined algorithm; no dependency for a core tool. |
| CSV | `lib/dev/csv.ts` (298 lines) | Needs precise control over quoting, header handling, warnings and prototype-safe keys (a `__proto__` header bug was found and fixed). |
| JWT decoding | `lib/dev/jwt.ts` | Decode-only; a library would add attack surface for no benefit. |
| Image metadata | `lib/image/metadata.ts`, `exif.ts` | Byte-level removal keeps pixels identical (no re-encode); canvas libraries would re-encode. |
| Rate limits and lockouts | `backend/app/core/ratelimit.py`, `attempts.py` | Needs per-client and per-file counters and a private-network proxy trust list. |
| Security headers, request IDs | `core/headers.py`, `core/middleware.py` | Few lines of ASGI. |

Trade-off: more code to test and own, in return for no extra dependencies and exact behaviour. Tests are large (Vitest 1,469 tests at the last run recorded in this repo; pytest around 190 plus skipped real-qpdf cases).

---

## F. Test and quality tools

| Tool | Role | Why [Assessment unless tagged] |
| --- | --- | --- |
| Vitest 5.1.2 + jsdom + Testing Library | unit and component tests | Shares Vite's config and transforms [Documented in `CLAUDE.md` as the unit-test tool]. |
| Playwright 1.66.0 | end-to-end tests in "desktop" (Desktop Chrome) and "mobile" (Pixel 7) projects | Documented as the e2e tool; verified output in a real browser. Chromium only; Firefox and Safari are untested. |
| pytest, httpx, pytest-cov | backend tests | Documented; httpx is the client for FastAPI test calls. |
| Ruff, mypy (strict) | lint, format and static typing | Documented; Ruff replaces flake8, isort and black in one tool. |
| ESLint 10, Prettier 3 | frontend lint and format | Standard pairing with TypeScript. |
| pip-audit, `npm audit`, pip-licenses, in-repo licence checkers | vulnerability and licence gates | `check-licenses.mjs` replaced a third-party checker that had advisories [Documented]. |

Independent oracles are a deliberate part of quality: PDF output is re-read with pypdf and rendered with PDFium (`pypdfium2`, not shipped); spreadsheets with openpyxl; formats with Python's YAML; cron with a brute-force reference. None of these are in the requirements files.

---

## G. Infrastructure

- **Nginx (`nginxinc/nginx-unprivileged:stable-alpine`)** serves the static build, proxies `/api/`, sets security headers and compression, returns real 404s, and runs as a non-root user [Documented in `CLAUDE.md` as the reverse proxy]. Alternative: Caddy. [Assessment] Nginx was chosen for familiarity and fine control; the host already runs Nginx for other apps.
- **Docker Compose** builds and runs the two images with `read_only`, `cap_drop: [ALL]`, `no-new-privileges`, memory and process limits and log rotation (`docker-compose.prod.yml`). Docker is not itself a complete sandbox [Documented]. Kubernetes was ruled out for the initial release [Documented].
- **No database, cache, queue or external monitoring.** Job state is short-lived files under a tmpfs; cleanup is an `asyncio` task plus a sweep at start-up (`app/main.py`, `app/storage/jobs.py`). Logging is the standard-library `logging` module. [Assessment] If demand grows, the first additions would be an error tracker and an uptime check; nothing in the code needs a queue yet.
