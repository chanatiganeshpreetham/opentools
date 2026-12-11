# Contributing to OpenTools

Setup commands below were run in Phase 1 (Windows/PowerShell).

## Ground rules
- Read `CLAUDE.md`; it is authoritative for architecture, security, licensing and testing requirements.
- One coherent change per pull request. No unrelated refactors.
- No paid APIs, proprietary SDKs, or external document-processing services.
- New dependency? Follow the license gate in `docs/DEPENDENCIES.md` first (exact pinned version, transitive
  licenses, native binaries). PyMuPDF, Ghostscript and FFmpeg are not allowed without a maintainer decision.
- Treat uploaded files as untrusted; never log file contents or secrets; never commit user documents.

## Local setup
```powershell
# backend
python -m venv venv; .\venv\Scripts\Activate.ps1
pip install -r backend/requirements-dev.txt
cd backend; ruff check .; ruff format --check .; mypy app tests scripts; pytest --cov=app
# frontend
cd frontend; npm ci; npm run lint; npm run typecheck; npm test; npm run build
```
After changing API routes or models: `cd backend; $env:PYTHONPATH='.'; python scripts/export_openapi.py`, then
`cd ../frontend; npm run gen:api` (CI fails on drift). License checks: `python scripts/check_licenses.py` and
`npm run licenses`. E2E: start the backend, run `npm run build; npx vite preview --port 4173`, then `npm run e2e`.
Docker Compose: `docker compose up --build` (unverified as of Phase 1).

## Pull requests
Include: what changed, how it was tested (exact commands and results), license/security implications, and doc
updates (`docs/PROJECT_STATUS.md`, `docs/ROADMAP.md`). Failing required checks must not be described as passing.

## License
By contributing you agree your contributions are licensed under the MIT License.
