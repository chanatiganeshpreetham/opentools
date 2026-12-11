# OpenTools

A free, privacy-first, open-source collection of practical online utilities for PDFs, images, developer tasks,
data and everyday business workflows.

> **Status: Phase 4 (developer tools).** The 8 developer tools ([`docs/TOOLS_DEVELOPER.md`](docs/TOOLS_DEVELOPER.md)), the 8 PDF tools ([`docs/TOOLS_PDF.md`](docs/TOOLS_PDF.md)) and 5 image tools
> ([`docs/TOOLS_IMAGES.md`](docs/TOOLS_IMAGES.md)) work; developer and spreadsheet tools are not built yet. This README describes the target product; see
> [`docs/PROJECT_STATUS.md`](docs/PROJECT_STATUS.md) for what actually exists.

## Principles
- Open-source libraries only; no paid APIs, proprietary SDKs or mandatory accounts for core features.
- **Browser-first:** tools run locally in your browser when practical; files are not uploaded in that case.
- **Server processing only when needed** (e.g. heavy conversions, OCR). Each tool states its processing mode
  (Local / Server / Hybrid). Server-side files are temporary and deleted within 30 minutes by default
  (configurable for self-hosters).
- No watermarks, forced sign-in or artificial feature limits.
- Hosting is not free: the public site and self-hosters bear bandwidth, storage and compute costs.

## Tools
Available: PDF merge, split, rotate, reorder, delete pages, PDF to images, images to PDF (all in your browser) and lossless PDF optimization (server).
Images (all in your browser): compress, resize, crop, convert format, remove EXIF/GPS metadata, with batch + ZIP.
Developer (all in your browser): JSON formatter/validator, JSON to CSV, CSV to JSON, Base64, URL encode/decode, UUID, SHA hashes, text diff ([`docs/TOOLS_DEVELOPER.md`](docs/TOOLS_DEVELOPER.md)).

## Planned tools (MVP)
Later: spreadsheet tools, OCR (after separate model-license audit), business documents.

## Stack
React + TypeScript + Vite + Tailwind; Python + FastAPI + Pydantic; Docker Compose + Nginx. Modular monolith,
no database in the initial release. Details: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Quick start
```powershell
# backend (Python 3.12), from the repo root
python -m venv venv; .\venv\Scripts\Activate.ps1
pip install -r backend/requirements-dev.txt
cd backend; uvicorn app.main:create_app --factory --port 8000
# frontend, in a second terminal
cd frontend; npm ci; npm run dev      # http://localhost:5173 (proxies /api to :8000)
```
Docker (written but **not yet verified**): `docker compose up --build`, then open http://localhost:8080.
Configuration: see `.env.example` (all `OPENTOOLS_*` variables; no API keys needed).

## Documentation
[Architecture](docs/ARCHITECTURE.md) · [Roadmap](docs/ROADMAP.md) · [Status](docs/PROJECT_STATUS.md) ·
[Dependencies](docs/DEPENDENCIES.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) ·
[Third-party notices](THIRD_PARTY_NOTICES.md)

## License
Original project code: MIT, see [`LICENSE`](LICENSE) (copyright holder name is provisional). Third-party
dependencies retain their own licenses.
