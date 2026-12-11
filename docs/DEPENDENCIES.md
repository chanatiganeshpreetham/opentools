# OpenTools — Dependency and License Decisions

Policy: see `CLAUDE.md` §6. Every dependency requires an exact pinned version, direct and transitive license
inspection, native-binary/bundled-asset review, and a row here **before** installation.

**Status (Phase 1):** foundation dependencies are installed. Their licenses below come from installed package
metadata, checked by `backend/scripts/check_licenses.py` and `frontend/scripts/check-licenses.mjs`. Metadata is
not a legal review; bundled notice files were not individually read. Phase 2+ rows remain unverified candidates.

## Installed (Phase 1)

**Backend runtime** (direct pins in `backend/requirements.txt`; 17 packages in the closure, all permissive):
fastapi 0.167.0 (MIT), uvicorn 0.56.0 (BSD-3), pydantic 2.14.4 (MIT), pydantic-settings 2.16.4 (MIT).
Transitive: starlette (BSD-3), anyio (MIT), click (BSD-3), h11 (MIT), idna (BSD-3), python-dotenv (BSD-3),
typing-extensions (PSF-2.0), opentelemetry-api (Apache-2.0), pydantic-core, annotated-types, annotated-doc,
typing-inspection (MIT). Transitive versions are not yet locked (see PROJECT_STATUS known issues).

**Backend dev** (`backend/requirements-dev.txt`): pytest 9.2.0, pytest-cov 7.1.0, httpx 0.29.0, ruff 0.17.7,
mypy 2.4.1, pip-audit 2.10.1, pip-licenses 6.0.1. Dev-only transitive packages include **MPL-2.0** components
(certifi, pathspec). They are not shipped in runtime images, so no distribution obligation arises from them.

**Frontend runtime** (9 packages, all MIT per metadata): react 19.3.1, react-dom 19.3.1,
react-router-dom 7.18.7 and transitives.

**Frontend dev (not shipped):** vite 8.4, @vitejs/plugin-react, typescript 5.9.3 (Apache-2.0; held below 7
because typescript-eslint and openapi-typescript peer ranges do not accept TS 7), tailwindcss 4.3 +
@tailwindcss/vite, vitest 5, jsdom, @testing-library/*, eslint 10, typescript-eslint, eslint-plugin-react-hooks,
prettier, @playwright/test (Apache-2.0; downloads browser binaries separately), openapi-typescript.
`npm audit`: 0 vulnerabilities. Exact versions are in `frontend/package-lock.json`.

**Container base images (not pulled or verified):** python:3.12-slim, node:24-slim,
nginxinc/nginx-unprivileged. Their OS packages carry their own licenses (including GPL components); review
before any public image distribution.

**Rejected:** license-checker-rseidelsohn (moderate advisories in transitive glob/minimatch) — replaced by an
in-repo script.

## Added in Phase 2 (license metadata checked 2026-12-11)
| Package | Version | License | Notes |
|---------|---------|---------|-------|
| pypdf | 7.3.1 | BSD-3-Clause | Backend runtime, pure Python. Its AES support needs the optional `cryptography` package, which is deliberately NOT installed (encrypted PDFs are rejected instead). |
| @cantoo/pdf-lib | 2.11.1 | MIT | Maintained fork of pdf-lib (upstream pdf-lib 1.17.1 has had no release since 2022). Brings tslib, culori, fflate, node-html-better-parser (permissive per `npm run licenses`). |
| pdfjs-dist | 6.5.438 | Apache-2.0 | Rendering. Worker, cmaps, standard fonts, wasm and ICC profiles are served from our own origin. Bundled font/ICC data licenses were NOT individually reviewed; do so before public release. |
| fflate | 0.8.4 | MIT | ZIP creation. |
Frontend runtime is now 18 packages (MIT 16, 0BSD 1, Apache-2.0 1); backend runtime 18 packages, all permissive.

## Candidates for later phases (unverified)
| Phase | Package | Purpose | Expected license | Gate status |
|-------|---------|---------|------------------|-------------|
| 2 | qpdf | structural optimization | Apache-2.0 | unverified |
| 2 | pypdfium2 | PDF rendering | review bundled PDFium notices | unverified |
| 3 | Pillow | images | MIT-CMU (HPND) | not adopted: Phase 3 is browser-only, no new dependency |
| 5 | openpyxl, pandas | spreadsheets | MIT / BSD-3 | unverified |
| 5 | PaddleOCR | OCR | Apache-2.0 code; **model weights audited separately** | deferred |

## Excluded by default
PyMuPDF (AGPL/commercial), Ghostscript (AGPL/commercial), FFmpeg (defer until build/obligations reviewed), any
paid API, proprietary SDK, hosted AI endpoint or commercial-key service. Adopting any requires an explicit
maintainer legal decision.

## Process
1. Pin the exact version; commit the lockfile (`package-lock.json`; Python lock file still to add).
2. Run the license inventories (including transitive dependencies) against the allowlist
   (MIT, BSD, Apache-2.0, ISC, HPND/MIT-CMU, PSF, 0BSD, CC0, Unlicense). Anything else is reported and decided.
3. Check native wheels/binaries and bundled fonts/data.
4. Record the decision here, update `THIRD_PARTY_NOTICES.md`, regenerate the SBOM.
