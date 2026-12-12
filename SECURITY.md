# Security Policy

Status: **Phase 1.** Implemented so far: error envelope without traces or paths, request IDs, no body logging,
random job IDs and filenames, path-traversal-safe job storage, TTL and startup cleanup, a size/extension/MIME/
magic-byte validation library, CORS allowlist, Nginx security headers and CSP, and hardened compose settings
(compose unverified). No upload route exists. Everything else below is still a requirement.

## Reporting a vulnerability
Do not open a public issue for security problems. Contact: **TODO — maintainers must provide a security contact
(or enable GitHub private vulnerability reporting) before any public release.** We will acknowledge reports and
coordinate disclosure.

## Threat model (summary)
Assets: users' uploaded files and results; server availability; host integrity.
Adversaries: malicious files (parser exploits, decompression/archive bombs, malformed PDFs/images), abusive
clients (resource exhaustion), attackers guessing job/download identifiers, SSRF attempts, path traversal via
filenames, XSS via rendered content.

## Required controls (server-side processing)
Size validation before processing; extension + declared MIME + magic-byte checks; ignore client filenames;
random server-side names and job IDs; per-job isolated directories; archive and decompression limits;
non-root workers; CPU/memory/disk/time limits; no outbound network for workers by default; read-only container
filesystem where practical; no Docker socket mounts; no rendering of uploaded HTML/documents in the app origin;
no arbitrary URL fetching (SSRF); rate limiting; generic error messages; no content or secret logging;
`secrets`-based download tokens.

## Phase 6 additions (2026-12-12)
- Rate limiting: Nginx `limit_req` on `/api/` and an in-process per-client limit in the backend (429, standard error envelope,
  `Retry-After`; health exempt). Counters are per process. `X-Forwarded-For` is believed only from configured trusted proxies
  (default: private ranges); spoofed headers from other peers are ignored (tested). Nginx overwrites the header with the peer address.
- API responses carry `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, a
  `default-src 'none'` CSP and `Cross-Origin-Resource-Policy: same-origin`. The Nginx config is parsed in tests (CSP has no
  `unsafe-eval` and no inline scripts, body size and timeouts consistent with the backend limits).
- Parsers in the browser (XML via DOMParser, YAML, TOML) have size, depth (200) and entity limits; spreadsheets have a
  measured decompression-bomb guard; PDF and image work is bounded by file-size limits. Worker-based regex runs are killed after 2 s.
- Known weaknesses: `style-src 'unsafe-inline'` remains (needed by inline styles; plan: remove or use hashes); the CSP has not been
  exercised in real browsers behind the shipped Nginx; no TLS or HSTS in the container (terminate TLS in front, see
  `docs/OPERATIONS.md`); rate-limit counters are per process; no external penetration test has been done; Docker is not a
  complete sandbox (shared kernel, native parser bugs, resource exhaustion).
- Supported versions: only the latest tagged release gets fixes. Reporting channel: still the TODO above.

## Retention
Server-side job files (completed, failed, abandoned) are deleted within 30 minutes by default
(`OPENTOOLS_RETENTION_MINUTES`), with a startup sweep for crash recovery. Nothing is persisted by default.
Browser-side tools do not upload files.

## Known limits
Docker is not a complete sandbox. Native parsers (PDF/image libraries) can have vulnerabilities; dependencies
are pinned, scanned, and updated. Public deployment requires the Phase 6 review first.
