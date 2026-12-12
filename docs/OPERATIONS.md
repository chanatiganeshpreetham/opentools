# Operations and self-hosting runbook

Status 2026-12-12: written from the code and configuration. The Docker images, `deploy.sh` and `docker-compose.prod.yml`
have NOT been run on a server by the maintainers' tooling (no Docker on the development machine). Treat every step below
as unverified until you have done it once and recorded the result in `docs/PROJECT_STATUS.md`.

## What runs
- `web`: Nginx serving the built frontend, and proxying `/api/` to `backend`. Listens on 8080 inside the container.
- `backend`: FastAPI. Only reachable from `web`. Only three tools (`optimize-pdf`, `protect-pdf`, `unlock-pdf`) use it;
  the other 79 of the 82 tools run in the browser and never send files to the server.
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

## Compression: the host proxy must speak HTTP/1.1 to the container
The container's Nginx compresses text responses (`gzip_http_version 1.0`, `gzip_proxied any`, JS, CSS, JSON, SVG,
manifest, XML, wasm). A host Nginx that proxies with its default HTTP/1.0 used to defeat this (measured before the fix:
the 344,562-byte entry script was served uncompressed, gzip would be about 101 KB). The container now compresses either
way, but keep the host on HTTP/1.1 as well (keep-alive to the container). On an EXISTING host block, in the
`location /` that has `proxy_pass http://127.0.0.1:<port>;`, add:

    proxy_http_version 1.1;
    proxy_set_header Connection "";

then:

    sudo nginx -t && sudo systemctl reload nginx

Do not enable `gzip on` at the host for this site as well: the response would be compressed once, by the container.
Verify after the next deploy (see "Verify a deployment" below). Brotli is not available in the stock Nginx image; it would
save a further 14 to 15 percent and needs a module or a CDN, which is not set up.

## Host-level settings the container cannot apply (owner action)
These belong in the 443 `server { }` block that certbot generated (HSTS must only ever be sent over HTTPS):

    server_tokens off;
    add_header Strict-Transport-Security "max-age=31536000" always;

`server_tokens off;` can instead go once in the `http { }` block of `/etc/nginx/nginx.conf`. No `includeSubDomains` or
`preload`: the site is a subdomain of a company domain whose other subdomains the maintainers do not control. Reload with
`sudo nginx -t && sudo systemctl reload nginx`. Not done by this repository, because the host block is not in it.

## Public origin, sitemap and unknown paths
- `SITE_URL` (for example `https://tools.example.com`, an origin with no path) is a build argument of the web image.
  `deploy.sh` exports `SITE_URL=https://$DEPLOY_DOMAIN` when `DEPLOY_DOMAIN` is set (in `.deploy.env` or the
  environment) unless `SITE_URL` is already set. It controls `sitemap.xml`, canonical and Open Graph URLs. With neither
  set, the build writes `robots.txt` without a `Sitemap:` line and no `sitemap.xml` (and `/sitemap.xml` is then a real 404).
  Plain `docker compose up --build` honours `SITE_URL` from the shell or `.env` the same way.
- The build writes one HTML file per real route (`/`, `about`, `privacy`, `tools/<id>`) with its own title,
  description, canonical, Open Graph, Twitter and JSON-LD tags and a short `<noscript>` summary, plus `404.html`
  (`noindex`). The route list is read from `src/App.tsx`; a router change the generator does not understand fails the
  build, because Nginx answers 404 for any path without a file (`try_files $uri $uri.html $uri/index.html =404`).
  React still renders everything client-side; for unknown paths Nginx answers HTTP 404 with the app shell and the client
  router shows its Not Found page. `/about/` redirects (301, relative) to `/about`.
- Caching: `/assets/*` (hashed) is immutable for a year; `/pdfjs/*` and `/favicon.svg` (not hashed) are public for one
  day; everything else is revalidated (`no-cache`).

## Container limits and log rotation
`docker-compose.prod.yml` and `docker-compose.yml` set, per service: `mem_limit` and `memswap_limit` (equal, so no swap),
`pids_limit`, `cpus`, and `json-file` log rotation (10 MB x 3 files). Sized for a shared 3.8 GB host, from the code's
limits and NOT from load tests: backend 1536 MB / 128 pids / 2 CPUs; web 320 MB (its `/tmp` tmpfs for upload buffering is
capped at 192 MB) / 64 pids / 1 CPU. The reasoning is in comments next to the numbers. If `docker stats` shows the
backend near its limit under your real files, raise `mem_limit`; an OOM-killed job shows as a failed request, not as a
hung one, and `docker inspect <container> --format '{{.State.OOMKilled}}'` says whether it happened.

## Verify a deployment
Replace `$SITE` with `https://your.domain` (or `http://127.0.0.1:<port>` for the container alone):

    SITE=https://opentools.crasenimpharma.in
    JS=$(curl -s $SITE/ | grep -o '/assets/index-[^"]*\.js' | head -1)
    curl -s -o /dev/null -D - -H 'Accept-Encoding: gzip' $SITE$JS | grep -iE '^(HTTP|content-encoding|vary|cache-control|content-length)'
    # expect: Content-Encoding: gzip, Vary: Accept-Encoding, one Cache-Control (public, max-age=31536000, immutable)
    for p in / /tools/merge-pdf /about /privacy /robots.txt /sitemap.xml; do printf '%s ' $p; curl -s -o /dev/null -w '%{http_code}\n' $SITE$p; done
    # expect: 200 for all (sitemap.xml 200 only when SITE_URL was set at build)
    for p in /nope /tools/xyz /.git/config /docs; do printf '%s ' $p; curl -s -o /dev/null -w '%{http_code}\n' $SITE$p; done
    # expect: 404 for all
    curl -sI $SITE/manifest.webmanifest | grep -i content-type          # expect application/manifest+json
    curl -s $SITE/tools/merge-pdf | grep -E '<title>|canonical|og:description|ld\+json'   # per-page head
    curl -s $SITE/robots.txt                                             # Sitemap: line present when SITE_URL set
    curl -sI $SITE/ | grep -iE 'strict-transport|^server:'               # HSTS present, Server without a version

## Bundle budget
`npm run build` is followed in CI by `node scripts/check-bundle-budget.mjs`, which fails when the home entry script or a
typical tool route (the entry plus its statically imported chunks) grows past a gzip budget set from measured values with
about 10 percent headroom. Run it with `--report` to print the table. If a change legitimately adds weight, re-measure and
raise the budget in the same commit, with the reason.

## Rate limiting
Two layers. Nginx: `limit_req` 10 requests/s per client with a burst of 40 on `/api/` (429 on excess); health is exempt.
Backend: fixed window per client address, defaults 120 reads and 20 writes per 60 s, 429 with the standard error JSON
and `Retry-After`; health and ready are exempt. Per-client job limit: `OPENTOOLS_MAX_JOBS_PER_CLIENT` (default 1)
simultaneous server jobs per client address (same trusted-proxy rules); extra requests get 429 `client_busy`. The global
limit stays `OPENTOOLS_MAX_CONCURRENT_JOBS` (503 `busy`). Counters are per process: with several backend workers or replicas the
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
