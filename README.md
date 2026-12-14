# OpenTools

A free, privacy-first, open-source collection of practical online utilities for PDFs, images, developer tasks,
data and everyday business workflows.

Live: <https://opentools.ganeshpreethamchanati.com> · Built by [Ganesh Preetham Chanati](https://ganeshpreethamchanati.com) ([case study](https://ganeshpreethamchanati.com/projects/opentools/))

> **Status: Phases 1-4 implemented, plus the Phase 5 spreadsheet/text/QR/PDF-text increments (awaiting review).** Tool docs:
> [PDF](docs/TOOLS_PDF.md), [images](docs/TOOLS_IMAGES.md), [developer](docs/TOOLS_DEVELOPER.md), [text](docs/TOOLS_TEXT.md),
> [spreadsheets and data](docs/TOOLS_DATA.md). This README describes the target product; see
> [`docs/PROJECT_STATUS.md`](docs/PROJECT_STATUS.md) for what actually exists and what is not verified.

## Principles
- Open-source libraries only; no paid APIs, proprietary SDKs or mandatory accounts for core features.
- **Browser-first:** tools run locally in your browser when practical; files are not uploaded in that case.
- **Server processing only when needed** (e.g. heavy conversions, OCR). Each tool states its processing mode
  (Local / Server / Hybrid). Server-side files are temporary and deleted within 30 minutes by default
  (configurable for self-hosters).
- No watermarks, forced sign-in or artificial feature limits.
- Hosting is not free: the public site and self-hosters bear bandwidth, storage and compute costs.

## Tools
Available (88 tools, 85 run in your browser): PDF merge, split, rotate, reorder, delete pages, organize with thumbnails, fill forms, edit and sign, PDF to images, images to PDF, and (on the server) lossless PDF optimization, password protect and unlock.
Images (all in your browser): compress, resize, crop, convert format, remove EXIF/GPS metadata, with batch + ZIP.
Developer (all in your browser): JSON formatter/validator, JSON to CSV, CSV to JSON, Base64, URL encode/decode, UUID, SHA hashes, text diff, JWT decoder, timestamp converter, colour converter and contrast checker, QR code generator and reader, JSON/YAML/TOML/XML converter ([`docs/TOOLS_DEVELOPER.md`](docs/TOOLS_DEVELOPER.md)).
Text (all in your browser): case converter, word counter, line tools, find and replace, regex tester ([`docs/TOOLS_TEXT.md`](docs/TOOLS_TEXT.md)); also Markdown preview, HTML to Markdown and Markdown to PDF (real text PDF; no images, limited tables).
Spreadsheets (all in your browser): Excel to CSV, CSV to Excel, remove duplicate rows ([`docs/TOOLS_DATA.md`](docs/TOOLS_DATA.md)).
PDF text (all in your browser): extract text (scanned pages are detected; there is no OCR) and add page numbers ([`docs/TOOLS_PDF.md`](docs/TOOLS_PDF.md)).

## Planned tools (MVP)
Later: more spreadsheet tools, business documents. OCR, PDF protect/unlock and font-dependent document generators are not planned for now.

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
Production deployment: `./deploy.sh BRANCH VERSION` (for example `./deploy.sh main v0.5.0`) builds version-tagged images from
`docker-compose.prod.yml`, starts them and checks health. Set `OPENTOOLS_PORT` (default 8080); it binds to `127.0.0.1` by
default (`OPENTOOLS_BIND=0.0.0.0` to expose it). **Not yet run end to end: Docker is not installed on the development
machine.** Details and limits: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
Configuration: see `.env.example` (all `OPENTOOLS_*` variables; no API keys needed).

## Documentation
[Architecture](docs/ARCHITECTURE.md) · [Roadmap](docs/ROADMAP.md) · [Status](docs/PROJECT_STATUS.md) ·
[Dependencies](docs/DEPENDENCIES.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) ·
[Third-party notices](THIRD_PARTY_NOTICES.md)

## License
Original project code: MIT, see [`LICENSE`](LICENSE) (copyright holder name is provisional). Third-party
dependencies retain their own licenses.
