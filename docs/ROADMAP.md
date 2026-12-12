# OpenTools — Roadmap

Phases are sequential. A phase is complete only when its acceptance criteria pass with recorded evidence in
`docs/PROJECT_STATUS.md`. Work stops at each phase boundary for maintainer approval.

- [x] **Phase 0** — Repository assessment and project plan
- [x] **Phase 1** — Foundation (verified locally and by a green CI run incl. Docker Compose)
- [~] **Phase 2** — PDF utilities (implemented and tested; awaiting review, limitations in docs/TOOLS_PDF.md)
- [~] **Phase 3** — Image utilities (implemented and tested; awaiting review, limitations in docs/TOOLS_IMAGES.md)
- [~] **Phase 4** — Developer utilities (implemented and tested; awaiting review, limits in docs/TOOLS_DEVELOPER.md)
- [ ] **Phase 5** — Spreadsheet and document utilities (OCR evaluated separately)
- [ ] **Phase 6** — Production hardening and release

Recommended order note: the master prompt places PDF before developer tools. Developer tools are simpler and
fully browser-side, so they exercise the registry and UI sooner; the maintainer may reorder Phases 2–4. Default
is to keep the prompt's order.

## Phase 1 detailed plan (approved 2026-12-11; implemented, see PROJECT_STATUS.md for evidence)

### Objective
A running, tested, documented skeleton: frontend and backend talking to each other, one registered example tool,
safe upload/temp abstractions (no public upload route), Docker Compose + Nginx, CI, license audit automation.

### Scope
1. **Repo hygiene:** `git init` (no commits), `LICENSE` (MIT), root `Makefile`-free task docs using plain npm/py commands.
2. **Backend** (`backend/`): FastAPI app factory; `pydantic-settings` config from env; `/api/v1/health` (liveness)
   and `/api/v1/ready` (checks temp dir writable); uniform error envelope `{error:{code,message,request_id}}`
   with explicit exception types and no stack traces; request-ID middleware; tool registry (`ToolDefinition`
   Pydantic model + in-process registry) with `GET /api/v1/tools` and `GET /api/v1/tools/{id}`; one example
   registered tool: a metadata-only `json-formatter` entry (mode `browser`, `availability: planned`), so the
   registry is exercised without a fake working tool; `storage/` module: per-job isolated
   temp dirs with random IDs, size-capped write, TTL sweeper (default 30 min, env-configurable), startup sweep for
   crashed jobs; `validation/` module: size, extension, MIME and magic-byte checks (library-only, **no upload
   route**); JSON logging that never records bodies.
3. **Frontend** (`frontend/`): Vite + React + TypeScript `strict` (plus `noUncheckedIndexedAccess`); Tailwind CSS;
   router with Home, Tool category list, Tool page shell, About/Privacy; responsive nav with search over registry
   data; accessible layout (skip link, focus rings, landmarks); typed API client; processing-mode badge component
   (Local / Server / Hybrid); Vitest + Testing Library.
4. **Single source of truth for tool metadata:** backend registry is authoritative; `GET /api/v1/tools` feeds the
   frontend; TypeScript types generated from the backend OpenAPI schema (`openapi-typescript`) and checked in CI
   for drift. Static fallback is not hardcoded in the UI.
5. **Deployment:** `docker-compose.yml` (dev + prod-like profiles), backend Dockerfile (non-root, read-only rootfs
   where possible, healthcheck), frontend build stage served by Nginx, `nginx/nginx.conf` (reverse proxy `/api`,
   security headers, body-size limit, gzip), `.dockerignore`.
6. **Quality tooling:** Ruff (lint+format), mypy (strict), pytest + pytest-cov, ESLint, Prettier, `tsc --noEmit`,
   Vitest, Playwright smoke test (home loads, health/tools reachable).
7. **CI** (`.github/workflows/ci.yml`): backend lint/type/test, frontend lint/type/test/build, Playwright smoke,
   Compose build + healthcheck, `pip-licenses` + `license-checker` allowlist check, `pip-audit` + `npm audit`,
   SBOM generation (CycloneDX or SPDX via Apache-2.0/permissive tools; exact tool chosen at license gate).
8. **Docs:** update README quick start, ARCHITECTURE, DEPENDENCIES, SECURITY, PROJECT_STATUS.

### Dependencies (all candidates; each passes the license gate before install, pinned in lockfiles)
Backend: fastapi, uvicorn, pydantic, pydantic-settings, no libmagic (a small pure-Python magic-byte table instead), pytest, pytest-cov, httpx, ruff, mypy, pip-audit, pip-licenses.
Frontend: react, react-dom, react-router-dom, vite, typescript, tailwindcss, vitest, @testing-library/react,
eslint, prettier, @playwright/test, openapi-typescript, license-checker-rseidelsohn.
Not added: any PDF/image library (those belong to Phases 2–3), PyMuPDF, Ghostscript, FFmpeg, database, Redis, Celery.

### Risks
- **Docker not installed locally:** Compose acceptance cannot be verified here until Docker is installed; CI or
  the maintainer's machine would be needed. I will report this honestly rather than mark it passed.
- **ARM64 Windows:** local venv is ARM64; Phase 1 packages are pure-Python or have ARM64 wheels, but must be
  confirmed at install. Playwright browsers on win-arm64 may be limited.
- Transitive license surprises (e.g. MPL/LGPL packages in the JS tree) — handled by the allowlist check; any
  non-allowlisted license is reported, not silently accepted.

### Acceptance criteria
1. Documented commands start backend and frontend; the frontend renders the tool list from the backend.
2. `GET /api/v1/health` and `/ready` return correct status; error envelope verified for 404, validation and
   unhandled-error cases (no stack trace or path leakage).
3. Registry returns metadata including processing mode, limits and privacy/retention text.
4. Storage tests: random job IDs, path-traversal names rejected, size cap enforced, TTL sweep deletes expired and
   orphaned jobs, cleanup on failure.
5. Validation tests: wrong extension, spoofed MIME, bad magic bytes, oversize, empty, Unicode/odd filenames.
6. `ruff`, `mypy --strict`, `pytest`, `tsc`, `eslint`, `vitest`, production `vite build` all pass (exact output recorded).
7. Playwright smoke passes on a desktop and a mobile viewport.
8. `docker compose up` brings up healthy services and the app works through Nginx (**requires Docker; if
   unavailable it is listed as an unverified exception for approval**).
9. License and vulnerability reports generated; no non-allowlisted license; no paid service or API key needed.
10. Config, retention, and security defaults documented.

### Questions needing your decision
1. Copyright holder name for `LICENSE`?
2. OK to `git init` (no commits)? 
3. Install Docker locally, or accept Compose verification via CI only?
4. Keep Phase order (PDF → Image → Developer) or move Developer tools earlier?

## Phase 2 — PDF utilities
Merge, split, rotate, reorder, delete pages, PDF→images, images→PDF, structural optimization. Browser-first via
a vetted library (e.g. pdf-lib, MIT, plus PDF.js for rendering, to be license-reviewed) with backend (pypdf,
qpdf) where correctness or size demands it. Acceptance: page counts, order, rotation metadata, readability
verified on fixtures; encrypted/malformed/oversized inputs handled; no compression-ratio claims.

## Phase 3 — Image utilities
Compress, resize, crop, convert, EXIF removal, batch. Browser-only (canvas + byte-level metadata stripping); the Pillow fallback was judged unnecessary and not built.
Acceptance: dimensions, format, transparency, metadata checked on output; pixel-count limits for decompression bombs.

## Phase 4 — Developer utilities
JSON format/validate, JSON↔CSV, Base64, URL encode/decode, UUID, SHA-256 (Web Crypto), text diff. Browser-side.
Acceptance: Unicode, invalid input, large text, CSV quoting, documented nested-JSON limits.

## Phase 5 — Spreadsheet and document utilities
Excel duplicate cleaner, Excel→CSV, CSV cleanup, comparison, PDF text extraction; OCR only after separate
engine/model-weight license audit and a measured labeled-corpus evaluation.

## Phase 6 — Production hardening and release
Threat-model review, container hardening, rate limits, cleanup/crash-recovery verification, accessibility and
browser/mobile testing, load tests, SBOM, vulnerability scan, self-hosting guide, release checklist. No public
deployment without explicit authorization.


**Backlog added (2026-12-11):** the Phase 5 plan, UX plan, library licence checks and build order are in `docs/PRODUCT_BACKLOG.md`.

## Progress note (2026-12-12): backlog build order, increments 1-9
Implemented and tested locally, awaiting maintainer review (not marked complete): static tool catalogue and grouped Home,
ToolShell, dark mode, favourites/recent, per-tool titles, generated privacy page (`docs/SITE_UX.md`); text tools
(`docs/TOOLS_TEXT.md`); JWT, timestamp and colour tools; Excel to CSV, CSV to Excel, duplicate remover
(`docs/TOOLS_DATA.md`); PDF text extraction and page numbers; QR generator/reader and JSON/YAML/TOML/XML converter.
Added after the review (2026-12-12), also awaiting review: merge/split/clean/sort-filter/compare spreadsheets, PDF metadata,
HMAC, number base, password generator, cron explainer, word-level diff, keyboard shortcuts, About page.
Phase 5 items still open: large-file benchmarks, side-by-side diff, text tools TXT-6..8, image items
IMG-1/2, business generators that need no fonts (BIZ-2/3 not started). Skipped by
maintainer decision: OCR, PDF protect/unlock, font-dependent business generators.

## Progress note (2026-12-12, Phase 6 partial; NOT complete)
Done locally: rate limiting, API security headers, nginx limits and header tests, runbook, licence-text generation, CI steps
(the new compose steps are unverified), Markdown preview, unit converter, percentage and date calculators, reviewer defect fixes.
Still open for Phase 6: Docker run on a server, CSP in real browsers behind real nginx, browser matrix, screen-reader audit, load test,
external penetration test, release checklist. Batch C done: split PDF by size, crop PDF, rotate/flip image, favicon/ICO, JSON path and JSON diff, CSV statistics, per-client job limit. Batch D (8 tools: HTML entities, Unicode inspector, file checksum, PDF watermark, loan calculator, image watermark, EXIF viewer, palette), `docs/RELEASE_CHECKLIST.md` and `docs/ACCESSIBILITY.md` (plan only) written; release checklist and accessibility audit remain unexecuted. See `docs/PROJECT_STATUS.md`.

## Progress note (2026-12-12): Protect PDF and Unlock PDF
Implemented locally (see `docs/PDF_PROTECT_UNLOCK_SPEC.md` and PROJECT_STATUS.md). NOT complete: real-qpdf behaviour, the container image with qpdf,
Nginx dedicated rate-limit zone for the two endpoints and the Playwright/axe checks are unverified or open.
