# Architecture and dependency flows

All diagrams are drawn from the code at commit `dfa4b9f`. File names in the boxes are real. There is **no database,
queue or external API** in any of them, because the code has none. Where something is a judgement or I did not trace it,
the text says so.

## 1. Deployment and request path

Static files and the three backend tools are served by two containers behind the host's Nginx. Only `/api/` goes to Python.

```mermaid
flowchart LR
  U[Browser] -->|HTTPS 443| H[Host Nginx<br/>TLS, certbot]
  H -->|127.0.0.1:8091| W[web container<br/>nginx-unprivileged :8080<br/>frontend/nginx/nginx.conf]
  W -->|/ /assets /pdfjs /fonts| S[(Static build in the image<br/>dist/: JS, CSS, per-route HTML,<br/>pdf.js assets, Noto Sans)]
  W -->|/api/ with limit_req| B[backend container<br/>uvicorn + FastAPI :8000]
  B --> J[(tmpfs /jobs<br/>per-job folders, deleted<br/>after use and by sweep)]
  B -->|argument list, no shell| Q[qpdf binary]
  B -->|spawned process| P[pypdf worker]
```

Notes: the backend container is read-only with `cap_drop: ALL`, memory 1.5 GB and a pids limit (`docker-compose.prod.yml`). The
browser never talks to the backend for the 83 browser-only tools.

## 2. What happens on a request to the backend

Starlette runs the most recently added middleware first, so the order below follows `app/main.py`.

```mermaid
flowchart TD
  R[Request from web container] --> M1[RequestIdMiddleware<br/>core/middleware.py]
  M1 --> M2[CORSMiddleware<br/>GET only]
  M2 --> M3[SecurityHeadersMiddleware<br/>core/headers.py]
  M3 --> M4[RateLimitMiddleware<br/>core/ratelimit.py<br/>reads, writes, password bucket]
  M4 --> RT{Route}
  RT -->|GET /api/v1/health, /tools| REG[Registry<br/>registry/registry.py]
  RT -->|POST optimize| OPT[pdf_routes.optimize_pdf]
  RT -->|POST protect or unlock| LCK[pdf_routes.protect_pdf / unlock_pdf]
  OPT --> SEM[job_slot: asyncio.Semaphore<br/>+ per-client job limit]
  LCK --> SEM
  SEM --> TH[asyncio.to_thread service call]
  M4 -.->|error| ERR[core/errors.py<br/>safe error envelope]
```

## 3. Protect PDF (backend) in order

```mermaid
sequenceDiagram
  participant B as Browser
  participant N as Nginx (web)
  participant R as pdf_routes.protect_pdf
  participant F as tools/pdf/form.py<br/>(python-multipart)
  participant S as PdfLockService.protect<br/>(tools/pdf/lock.py)
  participant Q as qpdf
  B->>N: POST multipart (file + password in body)
  N->>R: proxy /api/v1/...
  R->>R: size limit, rate and job slot checks
  R->>F: parse fields
  F-->>R: file bytes, password, options
  R->>S: to_thread(protect)
  S->>S: validate size, extension, MIME, signature
  S->>S: job dir; password into a restricted temp file
  S->>Q: encrypt AES-256 (no password in argv)
  Q-->>S: output file
  S->>Q: re-check output
  S-->>R: bytes (job dir wiped, password file wiped)
  R-->>B: PDF response
```

Unlock follows the same shape with `PdfLockService.unlock`, and adds `AttemptTracker` (`core/attempts.py`) checks before and
after: five wrong passwords per client in 15 minutes, ten per file fingerprint in an hour (defaults in `core/config.py`).

## 4. Compress PDF (backend, isolated process)

```mermaid
flowchart LR
  A[optimize_pdf route] --> V[validate_upload<br/>validation/files.py]
  V --> JB[JobStorage.create_job<br/>storage/jobs.py]
  JB --> RI[run_isolated<br/>tools/runner.py<br/>multiprocessing spawn + timeout]
  RI --> OF[optimize_file<br/>tools/pdf/optimize.py<br/>RLIMIT_AS on Linux]
  OF --> PP[pypdf<br/>compress streams,<br/>merge identical objects]
  PP --> OUT[output bytes]
  OUT --> CL[delete job dir]
```

## 5. How browser-side PDF tools use their libraries

```mermaid
flowchart TD
  UI[Tool page<br/>src/tools/*] --> LIB[lib/pdf/*]
  LIB --> PL[@cantoo/pdf-lib<br/>load, copyPages, draw, forms]
  LIB --> PJ[pdfjs-dist<br/>render, text, thumbnails]
  LIB --> ZIP[lib/zip.ts -> fflate]
  PL -.lazy.-> FK[@cantoo/fontkit<br/>lib/pdf/fonts/fontService.ts]
  FK --> NS[(Noto Sans WOFF<br/>/fonts/noto-sans/)]
  PJ --> PW[(pdf.js worker + cmaps<br/>/pdfjs/ from our origin)]
  LIB --> GEO[lib/pdf/geometry<br/>rotation, boxes, UserUnit]
  GEO --> EXP[annotate/export.ts<br/>draws edits onto pages]
  PL --> EXP
  EXP --> DL[Download via lib/download.ts]
  ZIP --> DL
```

Merge, split, rotate, reorder, delete, crop, metadata, watermark and page numbers use only the left branch. Edit PDF, Fill PDF
form and Sign PDF use all of it. No network request carries document bytes.

## 6. Spreadsheet tools

```mermaid
flowchart LR
  T[Tool page<br/>tools/data/*] --> DR[dataRunner.ts<br/>runDataInWorker]
  DR -->|postMessage| WK[data.worker.ts<br/>Web Worker]
  WK --> JB[jobs.ts runDataJob]
  JB --> ZG[zipGuard.ts<br/>fflate Unzip, entry count]
  ZG --> RX[xlsxRead.ts<br/>read-excel-file]
  JB --> OPS[tableOps.ts, dedupe.ts, in-repo CSV]
  OPS --> WX[xlsxWrite.ts<br/>write-excel-file + fflate]
  WX --> DL[Download]
```

## 7. Frontend dependency map (runtime)

Arrows mean "imports". Only runtime packages are shown.

```mermaid
flowchart LR
  APP[App.tsx] --> RR[react-router-dom]
  APP --> RE[react + react-dom]
  APP --> TI[tools/index.ts<br/>React.lazy per tool]
  TI --> PDFT[PDF tools] --> PL[@cantoo/pdf-lib]
  PDFT --> PJ[pdfjs-dist]
  PDFT --> FK[@cantoo/fontkit]
  TI --> DATA[Spreadsheet tools] --> RX[read-excel-file]
  DATA --> WX[write-excel-file]
  DATA --> FF[fflate]
  PDFT --> FF
  TI --> DEV[Developer tools]
  DEV --> YM[yaml, smol-toml]
  DEV --> MK[marked + dompurify]
  DEV --> CR[cron-parser + cronstrue]
  DEV --> QR[qrcode-generator + jsqr]
  DEV --> WC[(WebCrypto, Intl, RegExp)]
  TI --> IMG[Image tools] --> CV[(Canvas, createImageBitmap)]
  IMG --> FF
```

## 8. Where each tool runs (decision made per tool)

```mermaid
flowchart TD
  Q1{Needs encryption or<br/>untrusted structural rewrite?}
  Q1 -->|yes| BE[Backend: qpdf or pypdf in isolated process<br/>3 tools]
  Q1 -->|no| Q2{Browser can do it correctly?}
  Q2 -->|yes| BR[Browser only<br/>83 tools]
  Q2 -->|no, large or native work| LATER[Deferred: OCR, Office to PDF, HEIC, real compression]
```

[Assessment] This is how the registry's `processing_mode` split behaves today (83 `browser`, 3 `backend`; checked in
`frontend/src/generated/tools.json`), phrased as a decision rule from `CLAUDE.md` section 4.

## 9. Single source of truth for tool metadata, and the build pipeline

```mermaid
flowchart LR
  REG[backend/app/registry/registry.py<br/>ToolRegistry, 86 tools] -->|scripts/export_tools.py| TJ[frontend/src/generated/tools.json]
  REG -->|scripts/export_openapi.py| OA[backend/openapi.json]
  OA -->|openapi-typescript| SC[frontend/src/api/schema.d.ts]
  TJ --> SEO[scripts/seo.ts<br/>per-route HTML, sitemap, robots]
  TJ --> UIx[Home, search, tool pages]
  SC --> API[src/api/client.ts fetch]
  CI[CI] -->|diff check| TJ
  CI -->|diff check| OA
  CI -->|diff check| SC
```

CI runs ruff, mypy, pytest, the three diff checks above, the licence and audit checks, the frontend lint, type-check, tests,
build and bundle budget, Playwright, and a Compose smoke test against the real Nginx image (`.github/workflows/ci.yml`).
I did not run CI for this document, and `gh` is not installed here, so I cannot say whether the latest run is green.

## 10. External integrations

There are none at run time. The code does not call third-party APIs, CDNs, analytics, fonts or model services. Services around
the product (hosting, DNS, a certificate authority, GitHub) never receive document contents.
