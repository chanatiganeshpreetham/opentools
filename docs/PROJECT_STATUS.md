# OpenTools — Project Status

**Status:** v0.8.1 (86 tools, commit f76afd0) is the last version the maintainer reported deploying to https://opentools.crasenimpharma.in. Pushed to `main` but NOT yet deployed (as far as I know): the link-preview image (4e37601), the Match text style picker (dfa4b9f), the technical documentation (81ea3ff) and, below, HTML to Markdown and Markdown to PDF (88 tools). CI results have never been checked by me (`gh` is not installed on the dev machine). No phase is marked complete.
**Current phase:** Phase 6 (hardening and operations) partly done; Phases 2-5 implemented
**Last updated:** 2026-12-13 (HTML to Markdown and Markdown to PDF)

## HTML to Markdown and Markdown to PDF (2026-12-13): IMPLEMENTED, local gates pass, not deployed (NOT marked complete)

Two browser-only tools (88 registered: 85 browser, 3 backend). Details, limits and measured accuracy: [`docs/TOOLS_TEXT.md`](TOOLS_TEXT.md).

- **html-to-markdown** (`turndown` 7.2.5 MIT + `turndown-plugin-gfm` 1.0.2 MIT; `@mixmark-io/domino` is installed but not bundled). Input is parsed in an inert DOMParser document; scripts, styles, frames and `javascript:` links are removed; lossy conversions are listed as warnings. Measured: 89 of 89 hand-derived fixtures equal; text round trip through `marked` equal for 82 of 82; independent markdown-it-py check 82 of 82 text and 68 of 68 structure. This is a corpus of small cases, not real-world pages.
- **markdown-to-pdf** (our own layout on `marked`'s lexer, `@cantoo/pdf-lib` and the Noto Sans pipeline). A real text PDF: headings, emphasis, links, nested lists, quotes, code (Courier), rules and simple tables. Not supported: images, table alignment and repeated table headers, CJK, RTL, emoji (refused by name). Measured with `scripts/verify_md2pdf_pypdf.py` (pypdf, pypdfium2): 14 PDFs, 56 pages, text equal and in order, fonts embedded, no character outside the margins, 2,146 of 2,146 text runs where the layout put them.
- **Gates I re-ran myself (2026-12-13):** `tsc -b --noEmit` clean; ESLint clean; Prettier clean; Vitest 77 files, 1,590 tests passed; `npm run licenses` 43 production packages, all permissive; `npm audit --omit=dev` 0 vulnerabilities; backend `ruff check` clean, `export_tools.py --check` in sync, `tests/test_registry.py` passed. **Reported by the engineer, not re-run by me:** Playwright `html-md-pdf.spec.ts` 10 of 10 (desktop and Pixel 7), bundle budgets met (HTML to Markdown 117,054 B gz, Markdown to PDF 114,958 B gz, both under 123,000), mypy strict clean, full pytest pass.
- **Not verified:** Acrobat, Preview and mobile PDF viewers; Firefox and Safari; screen readers; speed in a real browser (the figures are Node + jsdom); Home "Common jobs" tile and `docs/SITE_UX.md` were not updated.

## Technical documentation (2026-12-13)

`docs/technical/` holds six documents (library mapping, deep dive, technology comparison, licences, diagrams, interview prep). Reasons are tagged Documented or Assessment. They also record that `docs/DEPENDENCIES.md` was stale on DOMPurify and on the package count.

## Batch D (2026-12-12): IMPLEMENTED locally, UNCOMMITTED, not deployed (NOT marked complete)
Inputs: `docs/GAP_ANALYSIS.md`, `UX_AUDIT.md`, `TECH_AUDIT.md`, `QA_SWEEP.md`; independent review in `docs/TEST_REPORT_BATCH_D.md`.
- Platform: gzip behind an HTTP/1.0 proxy, real 404s with a noindex shell, per-route static head (title, description, canonical, Open Graph, JSON-LD) and
  `sitemap.xml`/`robots.txt` generated at build time (`SITE_URL`), manifest MIME type, caching, compose memory/pids/log limits, bundle budget in CI, image build
  skips `tsc` (CI type-checks), cache mounts. Text tools no longer download pdf-lib (JSON formatter 355,707 -> 110,880 B gzip).
- Tools: 15 new (image-to-base64, svg-to-png, compare-pdfs, timezone-converter, bmi/discount/tip calculators, text-hex-binary, morse-code, caesar-cipher,
  roman-numerals, number-to-words, slug-generator, string-escape, lorem-ipsum) plus QR presets: 82 tools. No new dependencies.
- UX: renames (Compress PDF, PDF to JPG / PNG, JPG / PNG to PDF, Convert image), Home job tiles and curated order, hand-picked related tools and a Next step
  block, one server notice, header categories, Help page, honest About wording, 44 px file inputs.
- QA defects fixed: unit-converter decimal comma, 360 px overflows, timestamp note, JSON formatter large-output preview, UUID v7 ordering, Markdown export and
  checkbox names, drop guard. Reviewer fixes: dark-mode contrast tokens, prettier, manifest and no-cache wording.
- Local results (reviewer): pytest 193 passed / 18 skipped (17 need real qpdf); vitest 1255 passed; full Playwright 528 passed / 14 skipped / 0 failed on
  `vite preview` (which is not nginx); tsc, eslint, prettier, audit, licences, builds, bundle budget clean.
- NOT verified: real nginx and Docker (run `nginx -t` on the built image before deploying; checklist in `TEST_REPORT_BATCH_D.md` section 9), host proxy
  change (`proxy_http_version 1.1`), Firefox/Safari, screen readers, physical drag-and-drop, load behaviour of the new container limits.
- Open: SECURITY.md contact (needs the owner's email), HSTS and `server_tokens off` at the host, `og:image`, UUID list after an invalid count, "minus fifth" in
  number-to-words, misleading "nothing on your device was changed" text on some errors, page thumbnails for organise tools.

## Protect PDF and Unlock PDF (2026-12-12): IMPLEMENTED locally, awaiting review (NOT marked complete)
What changed: two backend tools (`protect-pdf`, `unlock-pdf`, 67 tools registered), qpdf-based, `multipart/form-data` (python-multipart 0.0.34), password only in
0600 files in the job directory (never argv, URL, header, log, error); typed errors (`wrong_password`, `password_required`, `not_encrypted`,
`already_encrypted`, `unsupported_encryption`, `too_many_attempts`, `tool_unavailable`); own rate-limit bucket (6/60 s) and Unlock lockout (5 failures/15 min per
client, 10/hour per file fingerprint); output verified with qpdf before return; Dockerfile installs qpdf; CI installs qpdf and `cryptography` (test oracle only);
`frontend/src/lib/pdf/lock.ts` client with Vitest; tool ids mapped in `frontend/src/tools/index.ts`; other tools' "encrypted" messages now point to Unlock PDF;
registry, `tools.json`, `openapi.json`, `schema.d.ts` regenerated; docs (ARCHITECTURE, SECURITY, DEPENDENCIES, THIRD_PARTY_NOTICES, TOOLS_PDF, ROADMAP, `.env.example`).
Commands and results are in the engineer's report for this task; see "NOT verified" below.
NOT verified (no qpdf binary, no Docker on the dev machine): every real-qpdf behaviour (option names `--print=`, `--extract=`, `--assemble=`, `--modify-other=`,
`--annotate=`, `--form=`; `--is-encrypted`/`--show-encryption` output text "R = 6", "AESv3", "File is not encrypted"; "invalid password" stderr text; exit codes;
`@argsfile` handling of whitespace/quotes; certificate-encrypted classification); the image build with qpdf, its version and licence files; Nginx dedicated
`limit_req` zone for the two endpoints (not added; `frontend/nginx/nginx.conf` is outside this task's ownership); Playwright/axe checks. The tests in
`test_lock.py` use a pypdf-based stand-in, so they prove our plumbing, not qpdf. `test_lock_qpdf.py` has not been run anywhere yet.
Known limits: Protect rejects passwords starting with `-`, `@`, `#` or with leading/trailing spaces; lockout/rate counters are per process; permissions are advisory.

## Phase 6 and batch C (2026-12-12): IMPLEMENTED locally, awaiting review (NOT marked complete)
Done and verified locally:
- Backend: in-process per-client rate limiting (read and write budgets, 429 envelope + Retry-After, trusted-proxy X-Forwarded-For only
  from configured private ranges, health/ready exempt), security headers on API responses, validated `OPENTOOLS_TRUSTED_PROXIES`.
  Tests: window rollover, bounded memory, 500-way concurrency exactness, spoofing cases (`tests/test_ratelimit.py`).
- Deploy config tests parse `frontend/nginx/nginx.conf` (body size vs upload limit, timeouts vs job timeout, `limit_req`, XFF overwrite,
  per-location security headers, strict CSP) and check that `.env.example` lists exactly the variables the code reads.
- Docs: `docs/OPERATIONS.md` (runbook), `SECURITY.md` and `docs/ARCHITECTURE.md` sections, `.env.example` rewritten.
- Licence texts: `DEPENDENCY_LICENSES/npm-production.md` (34 packages, generated, `--check` in CI) and `python-runtime.md` (CI artifact only).
- CI: new steps added to `.github/workflows/ci.yml` (licence text checks, nginx -t, header and rate-limit curl checks in the compose job).
- New tools (4, 51 registered at that point): Markdown preview (marked 18.4.1 MIT, DOMPurify 3.5.1 under its Apache-2.0 option), unit converter
  (exact rationals), percentage calculator, date calculator. Oracles: Python Fraction/datetime/relativedelta (528 unit, 400 percentage and
  600 date cases), markdown-it-py (27 documents), 27 hostile Markdown samples checked structurally.
- Reviewer defects: CSV parser dropped a record that is only `""` (fixed at the parser; 2,500-text fuzz against Python csv.reader now matches);
  CSV to JSON type detection keeps text that would not print back identically (-0, 1.50, 1e3, 20 digits); URL form mode now follows
  application/x-www-form-urlencoded; JSON to CSV formula protection prefixes text only, not numbers like -5. The calc.test flake was my
  own fixture generator (it evaluated all five formulas eagerly, so a zero divisor failed even for other operations); fixed and deterministic.
- Results: pytest 103 passed; ruff, ruff format, mypy clean; vitest 925 passed (33 files); tsc, eslint, prettier clean; build OK;
  `node scripts/check-licenses.mjs` 35 production packages, `npm audit --omit=dev` 0 vulnerabilities; targeted Playwright
  (`e2e/phase6-tools.spec.ts`, `e2e/review-regressions.spec.ts`) 6 + review specs passed on desktop and mobile. The full Playwright suite was NOT re-run by me.

### Phase 6 continuation (same day)
- Server-side optimize path: per-client concurrent job limit (`OPENTOOLS_MAX_JOBS_PER_CLIENT`, default 1; 429 `client_busy`, slot released on success, failure and rejection; 3 new tests). `backend/openapi.json` re-exported and identical to the committed file; `schema.d.ts` needed no regeneration.
- New tools (6, 57 registered in total): split-PDF "by size" mode (in Split PDF), Crop PDF, Rotate and flip image, Favicon and ICO maker, JSON path query, JSON diff and patch, CSV statistics.
- Oracles (all dev-only, none shipped, none in requirements files): Pillow 13.0.0 (MIT-CMU) transpose for 300 rotate/flip cases and for five ICO files that our builder reproduces byte for byte (except the colour-planes field, 1 here, 0 in Pillow); pypdf cross-check of crop margins for rotation 0/90/180/270 (`scripts/verify_crop_pypdf.py`, run manually, all four OK); jsonpath-rfc9535 2.2.0 (MIT) for 2,880 JSONPath queries; jsonpatch 1.48 (BSD-3-Clause) for 900 patch applications (284 succeed, 616 must be refused); Python fractions/decimal for 120 CSV statistics files. Diff output is verified by applying it with the oracle-checked apply (300 random pairs plus edge cases).
- Limits stated in the UI/docs: JSONPath has no filters or functions (refused with a message); the JSON diff compares arrays position by position (valid but not always shortest); cropping only sets the visible area (content stays in the file); split by size can produce parts that together exceed the original, and a single page over the limit is kept alone and reported; the favicon tool relies on browser scaling.
- Results: pytest 106 passed; ruff, ruff format, mypy clean; vitest 957 passed (37 files); tsc, eslint, prettier clean; build OK; Playwright targeted: pdf-phase6, image-phase6, dev-phase6, phase6-tools, smoke, site, pdf-tools, review-regressions all pass on desktop and mobile (173 passed, 1 skipped in the last combined run, plus 6 each for the new specs). Full suite not run by me.

### Phase 6 batch D (same day): 8 more tools (65 registered in total) and the Reviewer S3 fixes
- New tools: HTML entities, Unicode inspector, File checksum verify, PDF watermark (standard Helvetica only: text must be WinAnsi/Latin-1, otherwise refused naming the characters), Loan and EMI calculator, Image watermark (text or logo; 9 positions or tiled; opacity), EXIF viewer (own reader, no dependency), Colour palette from image (median cut refined by nearest-colour averaging, with WCAG contrast).
- Oracles (dev-only, scripts in `frontend/scripts/gen_*_fixtures.py`, outputs committed): Python `html.unescape`/`html.entities` for 1,900 decode cases; `unicodedata` and Python normalisation for 300 property and 400 normalisation cases; hashlib for 21 sizes at block boundaries plus the NIST million-a vector; Python Decimal for 156 loans (every schedule row); Fraction source-over for 80 blend cases incl. alpha and clipping; Pillow 13.0.0 for 40 EXIF files in both byte orders. PDF watermark is checked with pdf.js (angle, size, centre for page rotations 0/90/180/270). Palette: synthetic three-colour images return the colours and shares within 2 points; WCAG contrast against known values.
- New generated data assets (no new runtime dependency): `src/lib/dev/entities.table.json` (2,231 WHATWG entities, 44 KB) and `charrefs.json`, both produced from Python `html.entities` (no separate licence: the WHATWG table is data).
- No Unicode character-name table is shipped (not licence-checked); the inspector shows code point, category, UTF-8/UTF-16 and escapes only.
- Reviewer S3 fixes: truncated JPEG now reported as damaged by Remove metadata (fixture `TINY_JPEG` previously lacked its EOI); Markdown preview demotes user headings so the page keeps one h1; xlsx-to-csv with integers above 2^53 and -0: the spreadsheet file already stores doubles, so digits are gone before we read them; the limit is stated in the tool and tested with a fixture; junk before `%PDF-` documented in `docs/TOOLS_PDF.md`; prettier run on the licence generator; json-diff-patch 360 px overflow not reproducible (now covered by tests on desktop and mobile).
- A defect found by the new e2e: the checksum tool's dropzone refused every file (`*/*` is not supported by the shared FileDropzone, which is UX-owned). The tool now uses a plain labelled file input. The shared component still lacks wildcard support; UX owner informed in the final report.
- New docs: `docs/RELEASE_CHECKLIST.md` (owner authorisation unchecked), `docs/ACCESSIBILITY.md` (audit plan, not executed).
- Final gates (2026-12-12): pytest 106 passed; ruff, ruff format, mypy (34 files) clean; `export_tools --check` in sync (65 tools); vitest 1007 passed (44 files); tsc, eslint (src + e2e), prettier clean; build OK; `check-licenses` 35 packages OK; `npm audit --omit=dev` 0 vulnerabilities; licence texts up to date (34 packages). Playwright targeted (smoke, site, review-regressions, pdf-phase6, image-phase6, image2-phase6, dev-phase6, dev2-phase6, phase6-tools; desktop and mobile): 229 passed, 1 skipped. The full suite (pdf-tools and the rest) was not re-run in this last pass; pdf-tools passed earlier in the round.

NOT done in Phase 6: running the Docker images on a server; CSP verified in real browsers behind real nginx (the test only parses the config);
the new CI compose steps have never run; browser matrix; screen-reader audit; external penetration test; load test; release checklist.

## Review fixes and batches B (2026-12-12): IMPLEMENTED locally, awaiting your review (not marked complete)
Review defects D1-D8 are resolved or explicitly deferred (see `docs/REVIEW_PHASE5.md`, section Resolved). New tools (10 added,
47 registered in total): merge, split, clean, sort/filter and compare spreadsheets; PDF metadata; HMAC generator; number base
converter; password generator; cron explainer. New dependencies: cronstrue 3.67.0 (MIT), cron-parser 5.10.7 (MIT, depends on
luxon 3.7.2, MIT). Text diff gained word-level highlighting.

Gate results (run 2026-12-12 on Windows ARM64, local, after the final change):
- pytest: 87 passed. ruff check and ruff format --check: clean (34 files). mypy: no issues in 21 files.
  `export_tools.py --check`: in sync (47 tools). pip-audit on requirements.txt: no known vulnerabilities.
- tsc -b: clean. eslint: clean. prettier --check: clean. vitest: 845 passed in 30 files.
- Production build OK; no `eval` or `new Function` in the built chunks; CSP unchanged (script-src 'self' 'wasm-unsafe-eval';
  style-src still has 'unsafe-inline', as before).
- Playwright (desktop + Pixel 7, `vite preview` build, backend restarted on :8000 serving the 47-tool registry): 293 passed, 1 skipped (the skip is a desktop-only test on the mobile project).
- `npm audit --omit=dev`: 0 vulnerabilities. `node scripts/check-licenses.mjs`: 32 production packages, all within the allowlist
  (MIT 26, Apache-2.0 2, BSD-3-Clause 1, ISC 1, 0BSD 1, BlueOak-1.0.0 1 [graceful-fs, pre-existing]).
- Independent oracles run (scripts in `frontend/scripts/`): XML vs ElementTree 24/0 mismatches; PDF text vs pypdf 12 pages/0;
  PDF metadata vs pypdf 0 failures; sort vs Python 300/0; diff vs GNU `diff --minimal` 300/0; HMAC vs Python hmac 32 cases;
  number base vs Python 518 cases; cron vs stdlib brute force 440 cases, 4 documented DST differences.
Not verified: the Playwright suite has not been run against the Nginx build (real CSP); deploy.sh and docker-compose.prod.yml
were never run; no large-file timings for spreadsheet batch B; scanned PDFs from real scanners; cron behaviour in half-hour DST
zones (tool reports fewer runs); xlsx files from other producers beyond the fixtures.
Next recommended: side-by-side diff, PDF watermark, text tools TXT-6..8, then Phase 6 hardening.

## Backlog increments 1-9 (2026-12-12): IMPLEMENTED locally, awaiting your review (not marked complete)
Built in `docs/PRODUCT_BACKLOG.md` order. Owner decisions applied: no fonts or font-dependent generators, no axe
tooling, no backend `text` category, encrypted PDFs still rejected (no protect/unlock), no OCR. Left uncommitted.

What was added (16 new tools, 37 in the catalogue; every one is `browser` mode, only the existing `optimize-pdf` uses the server):
1. UX foundation (`docs/SITE_UX.md`): static `tools.json` generated from the registry (drift-checked), grouped Home with
   chips and URL-state search, ToolShell, shared dropzone/result panel changes, dark mode, favourites/recent, per-tool
   titles and meta, generated Privacy page, 404, error boundary.
2. Text tools (`docs/TOOLS_TEXT.md`): case converter, word counter, line tools, find and replace, regex tester (runs in
   a Worker killed after 2 s, so a catastrophic pattern reports a time-out).
3. JWT decoder (RFC 7515 and jwt.io vectors; signature check by Web Crypto; `alg: none` never shown as valid), timestamp
   converter (BigInt; checked against Python `zoneinfo`), colour converter and WCAG contrast (checked against culori).
4. Excel to CSV, CSV to Excel, remove duplicate rows (`docs/TOOLS_DATA.md`).
5. PDF text extraction with scan detection, and page numbers (`docs/TOOLS_PDF.md`).
6. QR generator and reader, JSON/YAML/TOML/XML converter (`docs/TOOLS_DEVELOPER.md`).

Final gate run (2026-12-12, local, Windows ARM64; every command was run and its output read):
- Backend: `pytest` 87 passed; `ruff check` clean; `ruff format --check` 34 files formatted; `mypy` (app, tests, scripts) no issues.
- `export_tools.py --check`: tools.json in sync with the registry.
- Frontend: `npx tsc -b --noEmit` clean; `npx eslint .` clean; `npx prettier --check src e2e` clean;
  `npx vitest run` 748 passed (24 files; was 239 at Phase 4); `npm run build` OK.
- Playwright (desktop Chrome + Pixel 7): 238 passed (was 82), against `vite preview` of a fresh build.
- `npm audit --omit=dev`: 0 vulnerabilities. `node scripts/check-licenses.mjs`: 29 production packages, MIT 23, Apache-2.0 2,
  ISC 1, BSD-3-Clause 1, 0BSD 1, BlueOak-1.0.0 1.
- Built chunks scanned: no `eval`, no `new Function`, no Node-module imports (spreadsheet worker included).

Independent oracles used (not our own code checking itself): openpyxl (spreadsheet fixtures written and our output
re-read), PyYAML (YAML 1.1) and Python `tomllib` (our YAML/TOML output; 29 cases, 0 mismatches), jsQR (decodes every QR
we generate), pdf.js text positions (page-number placement on rotated pages), Python `zoneinfo`, GNU `wc`/`sort`,
culori, RFC vectors, brute-force references for duplicate removal.

Defects found by these tests and fixed: Wi-Fi payload did not escape a backslash; `=`/`<<` left unquoted in YAML broke
PyYAML; write-excel-file 4.1.1 corrupts files containing text such as `__proto__` (worked around, see `TOOLS_DATA.md`);
the QR library's default encoder drops non-Latin characters (forced UTF-8); a null item crashed text assembly.

Dependency decisions: `docs/DEPENDENCIES.md` (read-excel-file 9.3.26, write-excel-file pinned to 4.1.1 on purpose because
4.1.2+ fail `npm audit`, qrcode-generator 2.0.4, jsqr 1.4.0, yaml 2.9.1, smol-toml 1.9.1; culori dev-only). DOMPurify was
permitted but not needed. No backend dependency added.

Known issues:
- (Resolved) The text-diff "22 s freeze" was Playwright's fill() of a 2,500-line textarea, not the app; see `docs/SITE_UX.md`.
- jsQR is unmaintained upstream; write-excel-file is held at 4.1.1 until its newer versions' audit findings clear.
- `THIRD_PARTY_NOTICES.md` lists the new packages but full licence texts are still not compiled, and jsqr's LICENSE
  names no copyright holder.
- Number cells in `.xlsx` output use JavaScript's shortest representation; styles/widths/formulas are not read or written.
- Large-file performance was NOT benchmarked: the 25 MB / 200,000-row limits are caps, not measured guarantees.

NOT verified: Firefox and Safari (all tests are Chromium and Pixel 7 emulation); a manual screen-reader and
zoom/reflow accessibility audit; real-world spreadsheet/PDF corpora (fixtures are generated); Docker/CI for these
increments (the CI file gained a tools.json step but was not run); the OCR-free "scanned PDF" detection against real
scans (tested only with blank pages); behaviour of the new tools on devices with little memory; the live backend was
started before the registry changes (only `optimize-pdf` uses it).

Skipped on purpose: invoice and font-dependent business generators, PDF protect/unlock, OCR, camera QR scanning.

Next recommended task: your review of these increments, then a small real-document corpus (spreadsheets, scanned and
text PDFs) to measure behaviour, then Phase 6 hardening (notices, SBOM, accessibility audit, browser matrix).

## Phase 4 (developer utilities): IMPLEMENTED, awaiting your review (not marked complete)
Eight browser-only tools: JSON formatter/validator, JSON to CSV, CSV to JSON, Base64, URL encode/decode, UUID
(v4/v7), hash generator (SHA-256/1/384/512), text diff. No new dependencies; no new backend route (registry entries
only; `json-formatter` changed from planned to available). Conversion limits and decisions: `docs/TOOLS_DEVELOPER.md`.

Results (local, 2026-12-11):
- Backend: pytest 84 passed; ruff, ruff format, mypy --strict clean.
- Frontend: Vitest 239 passed (116 new in `src/lib/dev`); tsc strict, ESLint, Prettier clean; build OK.
- Playwright (desktop Chrome + Pixel 7): 82 passed (24 new developer-tool scenarios).
- `npm audit --omit=dev`: 0 vulnerabilities; licence check: 18 prod packages, MIT/0BSD/Apache-2.0 only.
- Test-found bug fixed: a CSV header named `__proto__` dropped its column; now kept as data.
Not verified: Firefox/Safari (JSON error wording differs), Web Workers for multi-MB inputs, CI for this phase,
manual accessibility audit. MD5 deliberately not offered.

## Phase 3 (image utilities): approved by maintainer; IMPLEMENTED
Five browser-only tools: compress, resize, crop, convert, remove metadata (batch + ZIP). No new dependencies,
no new backend route (registry entries only). Design, guarantees and limitations: `docs/TOOLS_IMAGES.md`.

Results (local, 2026-12-11):
- Backend: pytest 83 passed; ruff, ruff format, mypy --strict clean. OpenAPI and `schema.d.ts` regenerated.
- Frontend: Vitest 123 passed (53 new in `src/lib/image`); tsc strict, ESLint, Prettier clean; build OK.
- Playwright (desktop Chrome + Pixel 7): 58 passed (24 new image scenarios with decoded-pixel checks).
- `npm audit --omit=dev`: 0 vulnerabilities; licence check: 18 prod packages, MIT/0BSD/Apache-2.0 only.
Not verified: Firefox/Safari, real camera-file corpus, memory at ~100 MP, compression ratios, CI for this phase,
manual accessibility audit. Pillow deliberately not added.

## Phase 2 (PDF utilities): approved by maintainer; IMPLEMENTED, awaiting your review (not marked complete)
All 8 MVP PDF tools exist and pass their tests. Details, processing-mode decisions and the full limitations
list are in `docs/TOOLS_PDF.md`.
- Browser: merge, split, rotate, reorder, delete pages, PDF to images (pdf.js), images to PDF.
  Server: lossless optimize (pypdf in a killable subprocess; first real upload route).
- New dependencies (license gate passed on package metadata, see DEPENDENCIES.md): @cantoo/pdf-lib (MIT),
  pdfjs-dist (Apache-2.0), fflate (MIT), pypdf 7.3.1 (BSD-3). `npm audit` and `pip-audit`: no known vulnerabilities.
- Bugs found and fixed by testing: pypdf 7 renamed `compress_identical_objects` arguments (optimizer failed);
  AES-encrypted PDFs made pypdf fail with a missing-`cryptography` error and were reported as "damaged"
  (now reported as encrypted; `cryptography` deliberately not added); pdf-lib silently loaded truncated PDFs
  (now rejected); encrypted-PDF detection in the browser matched the wrong error name.

### Phase 2 results (local, 2026-12-11)
| Check | Result |
|-------|--------|
| backend `ruff check`, `ruff format --check`, `mypy --strict` | clean (32 files) |
| backend `pytest --cov=app` | **81 passed**, 91% (optimizer worker runs in a subprocess, so its lines are not measured) |
| OpenAPI export vs committed `openapi.json` | in sync |
| `pip-audit`, `check_licenses.py` | no vulnerabilities; 18 runtime packages, 0 need review |
| frontend `eslint`, `prettier --check`, `tsc -b` | clean |
| frontend `vitest run` | **70 passed** (59 in `src/lib/pdf`) |
| `npm run build` | success; main bundle 268 kB, pdf.js and pdf-lib load only when a tool is opened |
| `npm run licenses`, `npm audit` | 18 production packages (MIT 16, 0BSD 1, Apache-2.0 1); 0 vulnerabilities |
| `npx playwright test` (desktop Chrome + Pixel 7) against live backend | **34 passed** (15 PDF scenarios x 2 + 4 smoke) |
| Independent pypdf (strict) re-read of tool outputs | page counts, order, sizes, `/Rotate` all matched |

### Phase 2 NOT verified / open
- GitHub Actions run #3 on commit af7791f completed successfully (backend, frontend, e2e, compose; 2m 14s), so the
  Phase 2 code builds and passes on Linux x64 CI. The Nginx CSP (`script-src 'wasm-unsafe-eval'`, `worker-src blob:`)
  has still not been exercised with a real pdf.js render behind Nginx (CI e2e runs against `vite preview`, which
  sends no CSP header; compose only curls the API).
- Firefox and Safari; real-world PDF corpus; large-file performance; memory limits on Linux (`RLIMIT_AS`) were
  not exercised on Windows; no Web Workers (large files can freeze the tab); manual accessibility audit.
- Page annotations, bookmarks, forms are not preserved by merge/split/reorder/delete (documented).
- Rate limiting still deferred to Phase 6 (the server tool has only a concurrency cap).

## Environment
Windows 11 ARM64, Python 3.12.10 (ARM64 venv at `venv/`, untracked), Node v24.20.0, npm 11.19.0, git 2.56. Docker: not installed.

## Completed in Phase 1
- Backend (`backend/`): FastAPI app factory, env config (`OPENTOOLS_*`), `/api/v1/health`, `/api/v1/ready`,
  uniform error envelope (typed errors; no traces/paths), request-ID middleware (bodies never logged), tool
  registry + `GET /api/v1/tools[/{id}]` with one metadata-only example (`json-formatter`, browser, *planned*),
  per-job temp storage (random IDs, size cap, TTL sweeper + startup sweep), library-only upload validation
  (size/extension/MIME/magic bytes; **no upload route exists**), OpenAPI export script.
- Frontend (`frontend/`): Vite + React 19 + TypeScript strict (+`noUncheckedIndexedAccess`) + Tailwind 4; routes
  (tools list with search, tool page, privacy); responsive nav with skip link; Local/Server/Hybrid badge;
  API types generated from the backend OpenAPI schema (`src/api/schema.d.ts`).
- Deployment: `docker-compose.yml`, backend/frontend Dockerfiles (non-root, read-only rootfs, cap_drop ALL, tmpfs
  job dir), `frontend/nginx/nginx.conf` (proxy `/api`, security headers, CSP, body limit).
- CI: `.github/workflows/ci.yml` (lint, types, tests, build, OpenAPI/type drift, e2e, license allowlist,
  vulnerability audit, SBOM, compose smoke). **The workflow has never been run** (no git remote).
- `LICENSE` (MIT, holder defaulted to "OpenTools contributors" — please confirm), `git init` (no commits made).

## Commands run and actual results (2026-12-11)
| Command | Result |
|---------|--------|
| `ruff check .` / `ruff format .` (backend) | All checks passed |
| `mypy app tests scripts` (strict) | Success: no issues found in 24 source files |
| `pytest --cov=app` | **64 passed**, 98% coverage (1 deprecation warning: Starlette TestClient prefers `httpx2`) |
| `export_openapi.py` vs committed `openapi.json` | in sync |
| `pip-audit -r requirements.txt` | No known vulnerabilities found |
| `python scripts/check_licenses.py` | 17 runtime packages, 0 need review (see DEPENDENCIES.md) |
| `npm run lint` | clean |
| `npm run format` (prettier) | clean |
| `npm run typecheck` | clean |
| `npm test` (Vitest) | **11 passed** (2 files) |
| `npm run build` | success (JS 264 kB / 84 kB gzip) |
| `npm run licenses` | 9 production packages, all MIT |
| `npm audit` | 0 vulnerabilities |
| Live check: uvicorn + `vite preview`; curl `/health`, `/ready`, `/tools/x` (404) | correct bodies and envelope |
| `npx playwright test` (desktop Chrome + Pixel 7) vs live backend | **4 passed** |
| `npm sbom` / `pip-audit -f cyclonedx-json` | both generate valid-looking CycloneDX output (not schema-validated) |

## Verification update (2026-12-11, GitHub Actions run #1 on commit e4f97b5, private repo)
- CI passed all 4 jobs: backend, frontend (11 Vitest tests), e2e (Playwright), compose (`docker compose up -d --build --wait`,
  then curl of `/api/v1/health` and `/api/v1/tools` through Nginx on port 8080). This verifies the Dockerfiles, Compose file,
  Nginx proxy and healthchecks on Linux x64. Both CycloneDX SBOMs were produced as artifacts.
- Not verified: hardened-container behavior under real load, the CSP with pdfjs (Phase 2 UI not built yet), and
  accessibility/contrast (manual audit is Phase 6). CI logs show a Node 20 deprecation warning for the v4 actions.

## NOT verified (earlier note, superseded above for Docker/CI)
- Manual accessibility audit; Windows ARM64 vs Linux x64 differences (CI uses Linux x64).

## Known issues / limitations
- Backend transitive dependencies are not pinned/hashed (direct deps pinned in `requirements.txt`); add a lock file.
- `exceptiongroup` appears in the metadata closure but is excluded on Python ≥3.11 (not installed).
- TypeScript pinned to 5.9 because typescript-eslint and openapi-typescript do not yet support TS 7 peers.
- Rate limiting, per-process CPU/memory limits and worker network isolation are deferred (Phase 2/6).
- Nginx `client_max_body_size` is hard-coded (55m) and must be kept ≥ `OPENTOOLS_MAX_UPLOAD_MB`.

## Security and licensing decisions
- Dropped `license-checker-rseidelsohn` (transitive moderate advisories in glob/minimatch) in favor of an in-repo script.
- Docs UI (`/docs`) disabled when `OPENTOOLS_ENV=production`; CORS restricted to configured origins, GET only.
- No paid service, API key, database, Redis or Celery. All added dependencies are MIT/BSD/Apache/PSF per package metadata (record in `docs/DEPENDENCIES.md`).

## Decisions I made on your behalf (defaults — override if wrong)
1. License holder "OpenTools contributors". 2. `git init` done, nothing committed. 3. Phase order unchanged.
4. Docker not installed → Compose reported as unverified rather than skipped silently.

## Next (superseded by Phase 3 above; recommended next: Phase 4 developer utilities after review)
Review Phase 1. Then either install Docker to close the Compose exception, or accept CI-only verification. Recommended next: Phase 2 (PDF utilities), starting with a license review of pdf-lib / pypdf.
