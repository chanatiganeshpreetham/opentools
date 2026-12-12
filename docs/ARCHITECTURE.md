# OpenTools — Architecture

Status: **design (Phase 0)**. Nothing described here is implemented yet.

## Style
Modular monolith. One FastAPI process, one static frontend, one Nginx reverse proxy. No database, Redis or
Celery. Server-side jobs use short-lived per-job temp directories and in-process execution (a process pool is
added only if measured CPU load requires it, and the reason will be documented).

## Components
```
Browser (React + TS, Web Workers for local processing)
   │  static assets + /api/*
   ▼
Nginx  ── security headers, body-size limit, gzip, (rate limit in Phase 6)
   │  /api → backend
   ▼
FastAPI (Python)
   ├─ api/        thin route handlers (no business logic)
   ├─ core/       settings, error types, request IDs, logging
   ├─ registry/   ToolDefinition schema + registry (single source of tool metadata)
   ├─ storage/    per-job temp dirs, random IDs, size caps, TTL sweeper
   ├─ validation/ size, extension, MIME, magic-byte checks
   └─ tools/<category>/  service classes: validate → process → cleanup
```

## Tool contract
Every tool is a `ToolDefinition` (Pydantic): `id`, `name`, `category`, `description`, `input_formats`,
`output_formats`, `processing_mode` (`browser` | `backend` | `hybrid`), `limits` (max bytes, max files, max
pages/pixels, timeout), `multi_file`, `privacy` (retention text), `availability` (`available` | `planned`),
`docs_ref`. The backend registry is authoritative; the frontend reads `GET /api/v1/tools` and TypeScript types
are generated from the OpenAPI schema. Browser-only tools are still registered so the UI and docs stay
consistent, and their implementation lives in the frontend.

Backend tools implement a service interface with explicit `validate`, `process`, `cleanup` steps and raise typed
errors (`ValidationError`, `UnsupportedFormatError`, `LimitExceededError`, `ProcessingError`). Tools are
registered statically in code; no dynamic import of user-supplied names, no execution of user content.

## API conventions
- Prefix `/api/v1`. JSON. Errors: `{"error": {"code": "...", "message": "...", "request_id": "..."}}`; no stack
  traces or filesystem paths. `X-Request-ID` on every response.
- `/health` = liveness; `/ready` = dependencies (temp dir writable).
- No upload route exists until a tool needs one (Phase 2+).

## Data flows
**Browser mode:** file → read in browser → Web Worker → result Blob → download. No network request carries file
bytes. Limits: browser memory, tab lifetime, library capabilities (stated per tool).

**Backend mode (Phase 2+):** upload → size check (streamed) → extension + declared MIME + magic bytes →
write to `jobs/<random>/in/<random-name>` → process under timeout/resource limits → output to `jobs/<id>/out`
→ download via unguessable token (`secrets.token_urlsafe`) → deletion on completion, on failure, and by TTL
sweeper (default 30 minutes; also runs at startup to clear crashed jobs). Original filenames are never used as
paths.

## Frontend
React + TypeScript (strict) + Vite + Tailwind. Routes: home/search, category, tool page, privacy. A processing
mode badge (Local / Server / Hybrid) and retention note are shown on every tool and before any upload.
Accessibility baseline: landmarks, skip link, visible focus, keyboard-operable file picker, contrast checked.

## Deployment
Docker Compose: `nginx` (public) → `backend` (internal network only) with the frontend built into the Nginx
image. Backend runs non-root, read-only root filesystem with a tmpfs/volume for jobs, healthcheck, and
configurable limits. Workers get no outbound network by default. Docker is **not** a full sandbox: kernel
sharing, native-parser bugs (PDF/image libraries) and resource exhaustion remain risks, documented in
`SECURITY.md` and addressed further in Phase 6.

### Single-file production deployment (`deploy.sh`, `docker-compose.prod.yml`, `.gitattributes`)
Requested by the maintainer (same workflow as their LifeOS script, without database steps). These files were added
outside the Builder's scope and were NOT modified or run by the Builder; they are documented here from reading them.
- Usage: `./deploy.sh BRANCH VERSION`, for example `./deploy.sh main v0.5.0`. Run it on the server from a clean checkout.
- Environment: `OPENTOOLS_PORT` (default 8080), `OPENTOOLS_BIND` (default `127.0.0.1`, so only a local reverse proxy can
  reach it; set `0.0.0.0` to expose directly), `DEPLOY_ENV_FILE` (optional `.env.production`, non-secret overrides),
  `DEPLOY_COMPOSE_FILE`, `DEPLOY_APP_NAME`, `DEPLOY_HEALTHCHECK_URL`, `DEPLOY_KEEP_VERSIONS` (default 3).
- What it does: validates the branch and version, refuses to run over uncommitted or untracked source files, fetches the
  branch, builds version-tagged images (refuses a version tag that already exists), starts them with Docker Compose,
  waits up to 3 minutes for a healthy `/api/v1/health` answer, checks that `/api/v1/tools` through the proxy returns a
  non-empty list, then prunes images older than the newest N versions. If the health check fails it leaves the new
  version running for inspection and does NOT roll back.
- `docker-compose.prod.yml`: read-only root filesystems, `cap_drop: [ALL]`, `no-new-privileges`, tmpfs for `/jobs` and
  `/tmp`, retention and upload limits from `OPENTOOLS_*` variables. No secrets, database or volumes.
- `.gitattributes` keeps `*.sh`, `*.yml`, `Dockerfile` and `*.conf` on LF line endings so they run on Linux.
- NOT verified: these three files have not been run end to end (the earlier development `docker-compose.yml` was verified in CI run #1, see PROJECT_STATUS.md). Docker is not installed on the development machine, so the images,
  the compose file, the health checks, the real nginx CSP and `deploy.sh` itself are untested.

### Request path and limits (Phase 6)
Browser -> Nginx (`limit_req` on `/api/`, header and body timeouts, `client_max_body_size`, security headers/CSP) -> backend
ASGI stack, outermost first: request id, CORS, security headers, per-client rate limit, routes. Health and ready are exempt
from both limiters. Details and tuning: `docs/OPERATIONS.md`; threat model: `SECURITY.md`.

## Key trade-offs
- Browser-first reduces data exposure but is limited by device memory and library maturity; it is not assumed
  more accurate. Each tool documents its limits.
- No database means no accounts, history or resumable jobs; that is intentional for the MVP.
- In-process jobs are simple; a crash loses in-flight jobs (acceptable; temp data is swept on restart).

## Password tools: transport and pipeline decisions (protect-pdf, unlock-pdf)
- **Request format: `multipart/form-data` via python-multipart 0.0.34 (Apache-2.0).** Considered: a base64url UTF-8 header (rejected: headers are
  more likely to be recorded by proxies and tooling, and the product spec forbids them), a custom binary frame (rejected: invented format for
  clients to get wrong), and the query string (forbidden). Multipart handles Unicode (UTF-8 text fields) and lets the browser build the request with
  `FormData`. The body is first read under the existing streamed size limit (`max_upload_mb` plus 16 KB of form overhead), then parsed in memory with
  python-multipart's low-level `MultipartParser`; Starlette's `request.form()` is deliberately not used because it spools files to the system temp
  directory outside the job directory. Only the expected fields are accepted, each once; client file names are ignored.
- **Pipeline** (`app/tools/pdf/lock.py`): validate (size, signature, declared part type, `startxref` near the end so qpdf does not silently rebuild a
  damaged file) -> job directory -> classify with `qpdf --is-encrypted` -> run qpdf -> verify the output with qpdf (Protect: opens only with the user
  password, `R = 6`, AESv3, same page count; Unlock: `--check`, "File is not encrypted", same page count) -> read -> delete the job directory.
  Business logic is in the service; `app/api/pdf_routes.py` only reads the body, validates fields and maps to the service.
- **Protect** always writes AES-256 (R6). With no owner password a random one is used and discarded. **Unlock** tries exactly the supplied password
  (blank means qpdf's empty-password attempt, which opens owner-only files); unencrypted input is an error (`not_encrypted`), no file is returned.
- **qpdf runs in-process-tree, not in the multiprocessing worker used by optimize-pdf:** a plain `subprocess` with timeout, kill on expiry and, on
  Linux, `RLIMIT_AS`/`RLIMIT_CPU`/`RLIMIT_FSIZE` applied in the child. `preexec_fn` is used for that; Python documents it as unsafe with threads,
  and the call is made from a worker thread (`asyncio.to_thread`). The child function only calls `setrlimit`.
- **Typed errors:** `wrong_password`, `password_required`, `not_encrypted`, `already_encrypted`, `unsupported_encryption` (422); `too_many_attempts`
  (429 + `Retry-After`); `tool_unavailable` (503, qpdf missing); plus the existing validation, format, limit, timeout, busy errors.
