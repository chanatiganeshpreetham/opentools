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

## Password tools: protect-pdf and unlock-pdf (2026-12-12)
- **Transport.** The password is a field of a `multipart/form-data` body (over TLS on the public site). It is never in the URL, query string
  or a header. Plain HTTP exposes passwords; terminate TLS in front of self-hosted deployments.
- **Never visible to other processes.** qpdf is started with an argument list (no shell, no stdin, minimal environment). Passwords are written
  to random-named mode 0600 files inside the per-job directory and passed as `@argsfile` (Protect) or `--password-file` (Unlock); the files
  are overwritten with zeros and removed as soon as qpdf exits, and the job directory is removed in a `finally` on success and on every failure.
  Passwords with control characters (CR, LF, NUL, ...) are rejected. Limit: Protect also rejects passwords that start with `-`, `@` or `#` or
  start/end with a space, because they cannot be expressed unambiguously in qpdf's option file; the output is re-opened with the intended
  password before it is returned, so a password qpdf stored differently produces an error, not a file the user cannot open.
- **Never in logs or errors.** The request log records method, path, status and request id only. qpdf stdout/stderr is classified in memory and
  discarded; error messages are fixed strings. A test submits a marker password through success and failure paths and greps captured logs,
  response bodies and headers, argv of every qpdf call and job-directory names: zero hits (stand-in qpdf, see limits below).
- **No guessing service.** One password attempt per request. Own rate-limit bucket for both endpoints combined (default 6 requests per 60 s per
  client: `OPENTOOLS_RATE_LIMIT_PASSWORD_REQUESTS`, `OPENTOOLS_RATE_LIMIT_PASSWORD_WINDOW_SECONDS`) on top of the generic write limit; the
  per-client concurrent-job limit still applies. Unlock lockout: after 5 wrong or missing passwords in 15 minutes from one client (HTTP 429
  `too_many_attempts` with `Retry-After`), and 10 failures per file fingerprint (SHA-256 of the upload, held in memory only) per hour across all
  clients. Counters are per process, size-capped and reset on restart. These limits slow online guessing; they do not stop offline cracking of a
  file someone already holds, and the strength of the file's protection depends only on its password.
- **Permissions are advisory.** Print/copy/modify/annotate flags are requests that some PDF programs honour and others ignore. Anyone who can open the
  file can read it. Protect sets a random owner password when none is given. Unlock saves an unrestricted copy of owner-only files.
- **Limits of what was verified.** The real qpdf binary was not available on the development machine: the argument syntax, exit codes and message
  matching are written from qpdf's documentation and exercised only against a pypdf-based stand-in. `backend/tests/test_lock_qpdf.py` runs against the real
  binary and is executed in CI (which installs qpdf); until a CI run is green these behaviours are unverified.
