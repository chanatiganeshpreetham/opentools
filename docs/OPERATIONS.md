# Operations and self-hosting runbook

Status 2026-12-12: written from the code and configuration. The Docker images, `deploy.sh` and `docker-compose.prod.yml`
have NOT been run on a server by the maintainers' tooling (no Docker on the development machine). Treat every step below
as unverified until you have done it once and recorded the result in `docs/PROJECT_STATUS.md`.

## What runs
- `web`: Nginx serving the built frontend, and proxying `/api/` to `backend`. Listens on 8080 inside the container.
- `backend`: FastAPI. Only reachable from `web`. Only one tool (`optimize-pdf`) uses it; the other 46 tools run in the
  browser and never send files to the server.
- No database, no queue, no volumes. State is the short-lived job directory (a tmpfs) and in-memory rate-limit counters.

## Prerequisites
Docker with Compose v2, git, curl, python3 (for `deploy.sh`'s health check), a host port for the web container, and TLS
termination in front if the site is public (see below).

## Configuration
All variables are listed with defaults and meanings in `.env.example`. Put non-secret overrides in `.env.production`
(optional; `deploy.sh` reads it). There are no secrets. Notable pairs that must stay consistent:
- `OPENTOOLS_MAX_UPLOAD_MB` (50) must stay below Nginx `client_max_body_size` (55m). A test checks the shipped values.
- `OPENTOOLS_JOB_TIMEOUT_SECONDS` (120) must stay below Nginx `proxy_read_timeout` (130s). Also tested.

## First start and deploys
`./deploy.sh BRANCH VERSION` (for example `./deploy.sh main v0.6.0`) from a clean checkout. It builds images tagged with the
version, starts them, waits for `/api/v1/health` to report ok, checks `/api/v1/tools`, and keeps the newest 3 image
versions (`DEPLOY_KEEP_VERSIONS`). `OPENTOOLS_PORT` sets the host port (default 8080); `OPENTOOLS_BIND` defaults to
127.0.0.1, so by default only a reverse proxy on the same host can reach it.

## Upgrade and rollback
Each deploy is a new version tag, and the previous images stay on the host. To roll back, check out the previous tag/branch
and run `./deploy.sh BRANCH PREVIOUS_VERSION-rollback` (a version tag that already exists is refused by design, so use a new
label), or start the previous images manually with `DEPLOY_VERSION=<old> docker compose -f docker-compose.prod.yml up -d`.
`deploy.sh` does not roll back automatically when the health check fails; it leaves the new version running for inspection.

## Backups
Nothing to back up: there is no database and no user data. Uploaded files and results exist only in the backend's tmpfs
for `OPENTOOLS_RETENTION_MINUTES` (default 30) and are deleted by a sweep every `OPENTOOLS_CLEANUP_INTERVAL_SECONDS`
(default 300) and at every backend start (crash recovery). Restarting the backend therefore also clears all jobs.

## TLS and the reverse proxy
Terminate TLS in a proxy you control (Caddy, Nginx, a cloud load balancer) in front of `web`, bound to 127.0.0.1:8080.
Example Nginx server block on the host:

    location / {
      proxy_pass http://127.0.0.1:8080;
      proxy_set_header Host $host;
      proxy_set_header X-Forwarded-For $remote_addr;
    }

A ready template is in `deploy/host-nginx.opentools.conf.example` (replace the server name, enable it, run `nginx -t`,
reload, then `certbot --nginx -d <subdomain>`). Set `DEPLOY_DOMAIN=<subdomain>` when running `deploy.sh` to get a
warn-only public health check at the end. DNS: an `A` record for the subdomain pointing at the server's IPv4 address.

Add `Strict-Transport-Security: max-age=31536000` at that proxy only once HTTPS works for every page; it is deliberately
not set by the container, which does not know whether TLS is in front. When another proxy sits in front of the container's
Nginx, the container's per-client limit sees the proxy's address for everybody: configure `set_real_ip_from <proxy ip>;
real_ip_header X-Forwarded-For;` in `frontend/nginx/nginx.conf` so clients are told apart.

## Rate limiting
Two layers. Nginx: `limit_req` 10 requests/s per client with a burst of 40 on `/api/` (429 on excess); health is exempt.
Backend: fixed window per client address, defaults 120 reads and 20 writes per 60 s, 429 with the standard error JSON
Per-client job limit: `OPENTOOLS_MAX_JOBS_PER_CLIENT` (default 1) simultaneous optimize jobs per client address (same trusted-proxy rules); extra requests get 429 `client_busy`. The global limit stays `OPENTOOLS_MAX_CONCURRENT_JOBS` (503 `busy`). Counters are in memory and per process.
and `Retry-After`; health and ready are exempt. Counters are per process: with several backend workers or replicas the
effective limit multiplies, and a restart resets them. `X-Forwarded-For` is believed only when the direct peer is in
`OPENTOOLS_TRUSTED_PROXIES` (default: private ranges, i.e. the Nginx container); the rightmost entry that is not itself a
trusted proxy is the client. Tune by measuring your own traffic; the defaults are conservative guesses, not benchmarks.
If you publish the backend port to the internet, set `OPENTOOLS_TRUSTED_PROXIES=` (empty) so nobody can spoof the header.

## Logs
Backend logs one line per request: method, path, status and request id. Query strings, bodies, file names and file contents
are never logged. Nginx access logs contain client IPs by default; configure retention and anonymisation according to your
local law. Logs go to the container's stdout/stderr (`docker compose logs`).

## Health
`GET /api/v1/health` (process up) and `/api/v1/ready` (temp dir writable). Used by Docker and `deploy.sh`.

## Resource sizing
Browser tools use the visitor's device. The backend's cost is the optimise-PDF job: limits are `OPENTOOLS_MAX_UPLOAD_MB`,
`OPENTOOLS_MAX_CONCURRENT_JOBS`, `OPENTOOLS_JOB_MEMORY_MB` and the 512 MB job tmpfs. No capacity figures are published
because none were measured: run your own typical files at your own concurrency and watch memory and the tmpfs.

## Hardening checks you can run
- `pytest backend/tests/test_deploy_config.py backend/tests/test_ratelimit.py` (Nginx config values, limiter behaviour).
- After deploy: `curl -sI http://127.0.0.1:8080/` shows the CSP and security headers; `docker compose exec web nginx -t`.
- Burst test: 80 quick requests to `/api/v1/tools` should include HTTP 429 answers; `/api/v1/health` must never be 429.
- `node frontend/scripts/generate-licence-texts.mjs --check` and `python backend/scripts/check_licenses.py`.

## Not done (Phase 6 remaining)
Real Docker run on a server, CSP exercised in real browsers behind this Nginx (including pdf.js rendering), browser matrix
(Firefox, WebKit, iOS, Android), screen-reader audit, external penetration test, load testing.
