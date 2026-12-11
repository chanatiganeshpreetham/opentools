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

## Retention
Server-side job files (completed, failed, abandoned) are deleted within 30 minutes by default
(`OPENTOOLS_RETENTION_MINUTES`), with a startup sweep for crash recovery. Nothing is persisted by default.
Browser-side tools do not upload files.

## Known limits
Docker is not a complete sandbox. Native parsers (PDF/image libraries) can have vulnerabilities; dependencies
are pinned, scanned, and updated. Public deployment requires the Phase 6 review first.
