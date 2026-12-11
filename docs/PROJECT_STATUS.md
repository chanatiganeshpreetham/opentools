# OpenTools — Project Status

**Current phase:** Phase 1 — Foundation
**Status:** Implemented and verified locally, with one **unverified exception: Docker Compose** (Docker is not installed on the dev machine). Awaiting maintainer review; Phase 2 NOT started.
**Last updated:** 2026-12-11

## Phase 2 (PDF utilities) - IN PROGRESS
- Done and tested: backend `POST /api/v1/tools/optimize-pdf` (pypdf 7.3.1, lossless, isolated subprocess with
  timeout kill, size/page/concurrency limits, job-dir cleanup); 80 backend tests pass; ruff and mypy clean.
- Registered in the backend registry but **UI not built yet**: merge, split, rotate, reorder, delete pages,
  PDF to images, images to PDF (browser-side via @cantoo/pdf-lib, pdfjs-dist, fflate - installed, licenses
  checked: MIT/0BSD/Apache-2.0, npm audit clean). Registry marks them `available` prematurely; fix when UI lands.
- Not yet done: browser PDF library + tests, tool pages, Playwright output checks, docs/TOOLS_PDF.md.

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

## Next
Review Phase 1. Then either install Docker to close the Compose exception, or accept CI-only verification. Recommended next: Phase 2 (PDF utilities), starting with a license review of pdf-lib / pypdf.
