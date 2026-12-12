# OpenTools — Project Status

**Current phase:** Phase 5 in progress (backlog increments; Phases 2-4 implemented, Phases 2 and 3 approved by the maintainer, none marked complete)
**Status:** Phases 2-4 implemented; backlog increments 1-9 (below) implemented and tested locally, awaiting maintainer review. Nothing committed or deployed.
**Last updated:** 2026-12-12 (review fixes and batch B added below; nothing is committed or deployed)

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
