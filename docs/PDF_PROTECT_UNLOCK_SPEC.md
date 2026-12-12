# Spec: Protect PDF and Unlock PDF

Status: proposed (product-owner spec, not yet implemented). Authoritative inputs: `CLAUDE.md`, `docs/TOOLS_PDF.md`,
`SECURITY.md`, `docs/DEPENDENCIES.md`, and the existing `optimize-pdf` pipeline (`backend/app/api/pdf_routes.py`,
`backend/app/tools/pdf/service.py`, `backend/app/tools/runner.py`).

Tool IDs: `protect-pdf`, `unlock-pdf`. Category: PDF. Processing mode: **backend** (both).

## 0. Findings that shape this spec (verified against the repo, 2026-12-12)

1. **qpdf is NOT in the backend image today.** `backend/Dockerfile` does not install it, and `docs/DEPENDENCIES.md` lists it as
   "unverified". Adding it (Debian `qpdf` package, Apache-2.0 for qpdf 11+) is part of this work, including a pinned version, a
   `DEPENDENCIES.md` row, `THIRD_PARTY_NOTICES.md`, and an SBOM refresh. The version actually installed decides several behaviours
   below; those are marked "verify on pinned version".
2. **pypdf cannot be the encryptor.** It needs the `cryptography` package for AES, which the project deliberately excludes. pypdf is
   used here only as an independent test oracle (and its AES reading in tests needs `cryptography` in the dev/test environment only,
   never in the runtime image). qpdf is the only production engine.
3. **The current upload contract is a raw body (`Content-Type: application/pdf`) with no place for a password.** Passwords must not
   go in the URL or query string. The password travels in the request body (section 3.1).
4. The existing write rate limit is 20 requests per 60 s per client, which is far too loose for anything that tests passwords.
5. Today every encrypted PDF gets `encrypted_pdf` / "Remove the password and try again." with no pointer anywhere.

## 1. User stories

- U1. As someone sending a sensitive PDF, I want to add a password so that only people I give it to can open it.
- U2. As a Protect user, I want to optionally set a separate owner password and tick print/copy/modify restrictions, and I want to be
  told plainly that those restrictions are not strong protection.
- U3. As someone who owns a PDF and knows its password, I want to save an unprotected copy so I do not have to type the password every time.
- U4. As an Unlock user who typed the wrong password, I want to be told it was wrong and retry without re-selecting the file.
- U5. As a user who uploaded an encrypted PDF to another OpenTools tool, I want the error to send me to Unlock PDF.
- U6. As a privacy-conscious user, I want to know before uploading that these two tools use the server, what is kept, and for how long.
- U7. As a keyboard or screen-reader user, I want to complete both tools without a mouse.
- U8. As a self-hoster, I want stricter limits configurable by environment variables.

## 2. Scope, policy decisions

### 2.1 Encryption policy (Protect)
- Output is always **AES-256** (PDF 2.0, security handler revision 6), produced by qpdf (`--encrypt ... 256`). No option for RC4 or AES-128.
  Consequence to state in the UI: very old viewers (roughly pre-2010 Acrobat 8 and earlier, some embedded or e-reader apps) cannot open it.
- **User (open) password is required**, minimum 1 character; recommended 8+; the UI shows a length hint but does not enforce a complexity rule or
  a strength meter that claims security. Maximum 127 UTF-8 bytes (the AES-256 limit); longer is rejected with a clear message (never silently truncated).
- **Owner (permissions) password is optional.** If left empty it is set to a random per-job value that is discarded (never shown, logged, or stored),
  so permission flags cannot be changed by anyone without re-encrypting. If supplied it must differ from the user password (reject equal values).
- Permission flags (checkboxes, default all allowed): print, copy/extract text, modify, annotate/fill forms. Mapped to qpdf `--print=`, `--extract=`,
  `--modify=`, `--annotate=`, `--form=` (verify names and defaults on the pinned version).
- **Permission flags are advisory.** They are enforced only by viewers that choose to; anyone who can open the file (knows the user password)
  can read it, and many tools ignore the flags. The UI text next to the checkboxes must say exactly this (see 6.2). The tool must never describe
  the flags as "secure", "locked down" or "DRM". Only the user password gives real protection, and only as strong as the password chosen.
- Metadata is encrypted with the content (qpdf default). Not exposed as an option.
- Input already encrypted (any kind) -> Protect refuses with `already_encrypted` and tells the user to run Unlock PDF first. It does not re-encrypt.

### 2.2 Unlock policy
- Unlock requires the correct password **supplied by the user**. There is no guessing, no dictionary, no password list, no iteration over
  candidate passwords, no "try common passwords", no recovery of owner passwords from hashes, and no feature that makes repeated attempts easier.
  Any code path that tries more than one password per request is a defect (the single exception in 2.2.3 is not a guess).
- 2.2.1 Accepted inputs: AES-256 (R5 and R6), AES-128, RC4-128, RC4-40 (qpdf can read these). Output is **fully decrypted** (no encryption dictionary) and carries no
  restrictions. Reading weak crypto is allowed; nothing weak is ever written.
- 2.2.2 **Owner-only PDFs** (restrictions set, user password empty): **Unlock opens them with the password field left blank** and writes an unrestricted copy.
  This is what qpdf does (it opens any file whose user password is empty, and `--decrypt` writes it without restrictions; verify on the pinned version
  that no `--allow-...` refusal occurs). Rationale: such files already open in every viewer without any secret, restrictions are advisory, and
  requiring a password that does not exist would be a dead end. This is not a bypass of a secret. The UI states: "This file opens without a password
  but has usage restrictions. Unlock will save a copy without them. Only do this for files you are allowed to modify."
- 2.2.3 If the file needs a password and the field is blank, qpdf's attempt with the empty password is the only "try"; if it fails the response is
  `password_required`. If the file does not need one, the result is the 2.2.2 flow (or `not_encrypted`, 2.2.4).
- 2.2.4 Unencrypted input -> `not_encrypted` (422) "This PDF has no password or restrictions. Nothing to remove." No output file is offered
  (do not hand back a rewritten copy).
- 2.2.5 Certificate/public-key encrypted PDFs -> `unsupported_encryption` (422). Not supported (section 9).
- 2.2.6 Unlock does not remove digital signatures' invalidation caveat: an unlocked, rewritten file will fail signature validation. The UI warns when
  the input contains `/Sig` fields (best effort) that signatures become invalid. Signatures are otherwise out of scope.

### 2.3 Other tools
- `optimize-pdf` (server) and all browser PDF tools keep rejecting encrypted PDFs. Their message becomes:
  "This PDF is password-protected. Use Unlock PDF to remove the password first, then try again." with a link to `/tools/unlock-pdf`
  (or the router's real path). Existing error code `encrypted_pdf` is kept for compatibility.
- Input limits are shared with the existing pipeline: 50 MB default (`OPENTOOLS_MAX_UPLOAD_MB`), 1000 pages (`OPENTOOLS_MAX_PDF_PAGES`), 120 s timeout,
  `OPENTOOLS_MAX_CONCURRENT_JOBS`, one concurrent job per client.

## 3. Security and privacy requirements

### 3.1 Transport and request shape
- S1. The password is **never** in the URL path, query string, or a custom header. It is sent only in the request body over TLS (public site;
  self-hosters are told in `docs/OPERATIONS.md` that plain HTTP exposes passwords).
- S2. Request format (decision for the implementer, must be documented in `TOOLS_PDF.md`): `multipart/form-data` with fields `file`, `password`
  (and for Protect `owner_password`, `allow_print`, `allow_copy`, `allow_modify`, `allow_annotate`), or a documented single-body frame if adding
  `python-multipart` (Apache-2.0) fails license review. Either way: size is enforced while streaming (existing `_read_limited` behaviour), `Content-Length`
  validated, magic bytes `%PDF-` checked at offset 0, declared type checked, client filenames ignored. Password length is bounded before use.
- S3. The password is never in: access logs, application logs, exception messages, error responses, OpenAPI examples, metrics, request IDs,
  temp file or directory names, or the response headers. Nginx access log format must not include request bodies or `$request_body`.
  Test: submit a unique marker password, then grep captured app logs, Nginx logs, response bodies and headers, and the job directory listing
  for the marker; zero hits.
- S4. The password is **never a process argument visible in `ps`, `/proc/<pid>/cmdline`, or `docker top`**. Mechanism: write the secret(s) to a mode-0600 file
  inside the per-job directory and pass them via qpdf's file mechanisms (`--password-file=<path>` for Unlock; for Protect an `@argsfile`
  containing `--encrypt` and the passwords), or via an inherited pipe/file descriptor if the pinned qpdf supports it. The secret file is overwritten with zeros
  and unlinked as soon as qpdf exits, before the job dir is removed. Control characters (NUL, CR, LF) in passwords are rejected with a clear message
  (they cannot be expressed safely in those files). Test: while qpdf runs (use a deliberately slow input or a stub wrapper), read `/proc/*/cmdline`;
  the marker must not appear.
- S5. qpdf runs via `subprocess` with an argument list (never `shell=True`), no stdin, `cwd` = the job dir, a minimal environment (no secrets), the
  existing hard timeout (process killed), CPU and address-space rlimits (Linux), stdout/stderr captured and **never** returned or logged verbatim.
  Only an exit-code-and-classified-message mapping reaches the client. Worker has no network (same assumption as other jobs; documented in `SECURITY.md`).
- S6. Per-job directory with random name; input and output named by server (random), never from the client. **The job directory (input, output, secret file)
  is deleted in a `finally` on success AND on every failure path** (wrong password, corrupt, timeout, client disconnect, exception). The 30-minute TTL sweeper
  remains the crash backstop. Test with a directory listing before and after each case in the matrix.
- S7. Responses: `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Content-Disposition: attachment` with a fixed filename
  (`protected.pdf` / `unlocked.pdf`); never echo the client filename. Success response carries no password-derived data.
- S8. Passwords are never persisted client-side: not in `localStorage`/`sessionStorage`/IndexedDB/URL hash, not in React state longer than needed
  (cleared after the request completes or on tool reset), fields use `autocomplete="new-password"` (Protect) / `autocomplete="off"` (Unlock),
  no password in analytics or console output (the project has no analytics; keep it that way).
- S9. Error messages never contain the password, a hint about it, or qpdf's raw stderr, internal paths, or stack traces.

### 3.2 Abuse resistance (no password guessing service)
- R1. These two endpoints get their own rate-limit bucket (`pdfpw`), **separate from and much stricter than** the generic write bucket:
  default **6 requests per 60 s per client** for both endpoints combined (env: `OPENTOOLS_RATE_LIMIT_PASSWORD_REQUESTS`, `..._PASSWORD_WINDOW_SECONDS`),
  429 with the standard error envelope and `Retry-After`. Nginx gets a matching dedicated `limit_req` zone (suggest `rate=6r/m burst=3 nodelay`)
  for `location = /api/v1/tools/unlock-pdf` and `protect-pdf`.
- R2. **Failed-password lockout for Unlock:** after **5 wrong-password responses within 15 minutes** from one client key, further Unlock requests from that
  client get 429 `too_many_attempts` with `Retry-After` until the window expires (env-configurable, in-process counter like the existing limiter).
  The client key is the existing trusted-proxy-aware `client_key`. Successful unlocks do not reset the failed counter.
- R3. The lockout key also includes a short non-reversible fingerprint of the uploaded file (SHA-256 of the bytes, kept only in memory, bounded table) so
  that rotating the file name or splitting across clients behind one proxy does not help: **10 failures per file fingerprint per hour across all clients** also locks that file.
  The table holds no passwords and no file content, expires entries, and has a hard size cap (reuse the `MAX_TRACKED_CLIENTS` idea).
- R4. Responses for wrong password do not reveal anything about the password (no length, no prefix, no "close" hints). Timing differences between "wrong" and
  "no password supplied" are not security-relevant here and are not treated as a defect.
- R5. One password per request, one request per job slot (existing `max_jobs_per_client = 1` applies). The API accepts exactly one `password` field; extra or
  repeated fields -> 400. No batch endpoint for Unlock.
- R6. Limits are per process (known, as for the existing limiter); documented honestly in `SECURITY.md`. They slow guessing; they do not make it impossible
  against a determined attacker with many addresses, and the spec does not claim they do. The attacker already holds the file: offline cracking is out of
  the tool's control (AES-256 strength depends on the user's password), and the UI says so.
- R7. A test that tries 20 sequential wrong passwords must see 429 from attempt 6 onwards (R2) and must never see the server try more than one password per request.

### 3.3 Disclosure and retention (shown BEFORE upload)
- D1. On the tool page, above the file chooser and visible without scrolling at 360 px, a notice (not a collapsed accordion, not a modal dismissed once):
  "Server processing. This tool uploads your PDF and password to the OpenTools server (over an encrypted connection) because the work is done by qpdf on the server.
  Files and passwords are used only for this request, are not kept, and the temporary working folder is deleted as soon as the result is sent (or after an error);
  a safety sweep removes anything left over within 30 minutes. We do not log passwords or file contents. Browser-only tools on this site never upload files."
- D2. The retention number shown comes from the registry/config value (`OPENTOOLS_RETENTION_MINUTES`), not a hard-coded string, so self-hosters see their own value.
- D3. The "Protect/Unlock" button is disabled until a file is chosen and the notice is on screen; there is no pre-ticked consent trick. The notice is also in the registry
  `privacy` field and in the generated Privacy page.
- D4. The notice must not say "free hosting", "100% secure", "military-grade", or "unbreakable".

## 4. Registry and API contract

- Registry entries (`backend/app/registry`, then regenerated `tools.json`; do not hand-duplicate metadata): id, name, category `pdf`, description, input `application/pdf`,
  output `application/pdf`, processing mode `backend`, limits (size, pages), multiple files `false`, privacy/retention text (D1), status `available`, docs ref
  `docs/TOOLS_PDF.md`.
- Endpoints: `POST /api/v1/tools/protect-pdf`, `POST /api/v1/tools/unlock-pdf`. Success 200 `application/pdf`. Service classes mirror `PdfOptimizeService`
  (validate -> create job -> run qpdf -> verify -> read output -> delete job in `finally`); no business logic in route handlers.
- Error codes (standard envelope `{error:{code,message,request_id}}`):

| Code | HTTP | When |
|------|------|------|
| `validation_error` | 400 | missing/duplicate/overlong/control-character password, equal user and owner password, bad flag value |
| `unsupported_format` | 415 | wrong content type or no `%PDF-` at byte 0 |
| `limit_exceeded` | 413 | oversize or more than max pages |
| `already_encrypted` | 422 | Protect on an encrypted PDF |
| `not_encrypted` | 422 | Unlock on an unencrypted PDF |
| `password_required` | 422 | Unlock, file needs a password, field blank |
| `wrong_password` | 422 | Unlock, password does not open the file |
| `unsupported_encryption` | 422 | certificate/public-key or unknown handler |
| `processing_error` | 422 | corrupt, truncated, unreadable, or output failed verification |
| `too_many_attempts` | 429 | R2/R3 lockout |
| `rate_limited` / `client_busy` / `busy` | 429/429/503 | existing semantics |
| `timeout` | 504 | existing semantics |

- Server-side output verification before returning (defence against a silent qpdf misbehaviour): Protect re-opens the output with `qpdf --show-encryption`
  using the same secret file and requires R=6 / 256-bit AES and that opening without the password fails; Unlock requires `qpdf --check` exit 0 or 3 (warnings
  noted, not failure) and `--show-encryption` reporting "File is not encrypted". Failure -> `processing_error`, no output returned.
- Pre-checks classify input with `qpdf --show-encryption` (a read of the file, never executing it) without a password first, to choose between
  `not_encrypted`, `password_required`, `unsupported_encryption`, and the owner-only path. Truncated files (no `startxref` near the end) are rejected
  as today, not recovered silently (qpdf's reconstruction would hide damage); verify qpdf is invoked so that it does not "fix" damage and return success
  without a warning being treated as failure for Protect/Unlock.

## 5. Input matrix and acceptance criteria

Test fixtures are generated programmatically (qpdf, pypdf+`cryptography` in dev only, pdf-lib AES-256 already used in `test_optimize.py`) and
never contain sensitive data. Each row is one pass/fail test case; every row also asserts S6 (job directory empty afterwards) and S3 (no marker in logs).

| # | Tool | Input | Expected | Pass/fail check |
|---|------|-------|----------|-----------------|
| P1 | Protect | plain 3-page PDF, password `pw1`, no owner | 200, `protected.pdf` | AC-P1..P6 below |
| P2 | Protect | same + owner password + print=no, copy=no | 200 | `--show-encryption` shows print/extract denied; opens with user pw |
| P3 | Protect | already AES-256 encrypted | 422 `already_encrypted` | message mentions Unlock PDF |
| P4 | Protect | already RC4/AES-128 encrypted, owner-only | 422 `already_encrypted` | same |
| P5 | Protect | empty password | 400 `validation_error` | no job created |
| P6 | Protect | user pw == owner pw | 400 | |
| P7 | Protect | password of 127 bytes ok, 128 bytes rejected | 200 / 400 | boundary |
| P8 | Protect | unicode password (`pässwörd`, `密码`, emoji) | 200 | opens with the same Unicode string in qpdf and pypdf; document any viewer limits |
| P9 | Protect | password with CR, LF or NUL | 400 | |
| P10 | Protect | corrupt, truncated, 0 bytes, wrong signature (`MZ`...), wrong content type | 422 / 422 / 400 or 415 / 415 / 415 | existing semantics; no output |
| P11 | Protect | file at limit (50 MB) and limit+1 byte; 1000 and 1001 pages | 200 / 413; 200 / 413 | |
| P12 | Protect | non-ASCII upload filename (`résumé 你好.pdf`) and path-traversal filename (`../../x.pdf`) | 200 | server names ignore it; response filename fixed |
| P13 | Protect | PDF with metadata, bookmarks, form fields, rotated pages, attachments | 200 | page count, text, metadata preserved (AC-ACC) |
| U1 | Unlock | AES-256 (R6) + correct password | 200, no encryption | AC-U1..U5 |
| U2 | Unlock | AES-256 R5 (older Adobe extension) + correct password | 200 | |
| U3 | Unlock | AES-128 + correct password | 200 | |
| U4 | Unlock | RC4-128 and RC4-40 + correct password | 200, output has no encryption (nothing weak written) | |
| U5 | Unlock | owner-only (user pw empty), field blank | 200, restrictions gone | per 2.2.2; UI disclosure shown |
| U6 | Unlock | owner-only, field contains the owner password | 200 (either way opens) | |
| U7 | Unlock | user-password file, wrong password | 422 `wrong_password` | message in 6.4; counts toward R2 |
| U8 | Unlock | user-password file, blank password | 422 `password_required` | counts toward R2 |
| U9 | Unlock | unencrypted PDF | 422 `not_encrypted` | no file returned |
| U10 | Unlock | certificate-encrypted PDF | 422 `unsupported_encryption` | |
| U11 | Unlock | corrupt / truncated / empty / wrong signature / oversize | as P10/P11 | |
| U12 | Unlock | unicode password, 127-byte password, very long (10 000 chars) password | 200 / 200 / 400 | long input rejected before spawning qpdf |
| U13 | Unlock | 6th request in 60 s; 6th wrong password in 15 min (R2); 11th failure on one file from varied clients (R3) | 429 with `Retry-After` | no qpdf spawned for locked-out requests |
| U14 | Unlock | passwords that look like options (`--help`, `-x`, `@/etc/passwd`, `;rm`) | processed as plain passwords | proves no argv/shell injection |
| U15 | Both | client disconnects mid-upload; qpdf killed by timeout | no output, job dir gone | |
| U16 | Both | 2 concurrent requests from one client | second gets 429 `client_busy` | existing |
| X1 | Other tools | any encrypted PDF into `optimize-pdf` and into each browser PDF tool | rejection with text pointing to Unlock PDF | link target resolves |

### 5.1 Pass/fail acceptance criteria

Protect output (independent oracles: `qpdf --check`, `qpdf --show-encryption`, pypdf):
- AC-P1. `qpdf --show-encryption` on the output reports R = 6, 256-bit AES for strings, streams and embedded files, user password required.
- AC-P2. Opening with no password fails in qpdf (exit 2) and in pypdf (`PdfReadError`/needs password); opening with the user password succeeds.
- AC-P3. `qpdf --check --password=<pw> out.pdf` exits 0 (or 3 with a documented benign warning) and prints no `error`.
- AC-P4. The raw output bytes contain no plaintext marker string that was inside the original page content or Info dictionary (grep the bytes, including with
  object streams decoded).
- AC-P5. Wrong password to the output fails in qpdf and pypdf.
- AC-P6. With an owner password and restrictions: `--show-encryption` lists the denied permissions; opening with the owner password reports full permissions;
  the owner password given as the open password also opens the file.

Unlock output:
- AC-U1. `qpdf --show-encryption out.pdf` prints "File is not encrypted"; pypdf `is_encrypted` is False and opens it with no password.
- AC-U2. `qpdf --check out.pdf` exits 0 (or 3 with documented benign warning).
- AC-U3. The raw output contains no `/Encrypt` entry in the trailer.
- AC-U4. For U5/U6 (owner-only): output has no `/P` restrictions, no `/Encrypt`.
- AC-U5. No password, hint or marker appears in any response header, body, or log (S3).

Accuracy (both tools), compared with the original (and the unlocked/protected counterpart decrypted with qpdf as the oracle):
- AC-ACC1. Page count equal (pypdf and `qpdf --show-npages`).
- AC-ACC2. Per-page extracted text equal (pypdf `extract_text`, whitespace-normalized), on a corpus including multi-font, Unicode text, rotated pages, and a page with no text.
- AC-ACC3. Per-page `/MediaBox`, `/CropBox`, `/Rotate` equal.
- AC-ACC4. Document Info fields (Title, Author, Subject, Keywords, Creator, Producer, dates) equal after Unlock; after Protect they equal when read with the password
  (qpdf may rewrite Producer; if it does, the test asserts the other fields and documents the Producer difference rather than ignoring it silently).
- AC-ACC5. Outline/bookmarks count, AcroForm field names and values, embedded file names, and annotation counts per page equal. Any loss is listed in "known limitations", not hidden.
- AC-ACC6. Rendering oracle: render page 1 and the last page of the original and the result with pdf.js (or pypdfium2 in tests only) and require pixel-identical or a documented tolerance.
- AC-ACC7. Round trip: Protect(P) then Unlock(P) yields a file whose text/page/metadata checks (ACC1-4) equal the original. Measured on at least 10 distinct fixture PDFs.
- AC-ACC8. File size: no claim is made; the test records original and output sizes only.

Operational:
- AC-OP1. After every case in section 5, the job temp root contains zero entries for that job (test lists the directory before and after, including failure and timeout cases).
- AC-OP2. No process other than the test's own shows the marker password in `/proc/<pid>/cmdline` during execution (S4 test).
- AC-OP3. Response time: for a 50 MB / 1000-page limit file, either completes inside the 120 s timeout or returns `timeout`; no hung process remains (`pgrep qpdf` empty afterwards).
- AC-OP4. Logs captured during the whole matrix contain none of the marker passwords and no file contents.

## 6. UX requirements

### 6.1 Shared (both tools)
- Server badge: the standard processing-mode badge reading "Server" (not colour only), plus the D1 notice above the file chooser, repeated in the registry metadata.
- File chooser: drag-and-drop and a real keyboard-operable `<input type=file>` button; accepts only `.pdf`/`application/pdf`; shows file name and size; client-side size check against the limit
  with the same message as the server.
- Password input: `<input type="password">` with a visible `<label>` (not placeholder-only), a **Show/Hide** toggle that is a real `<button>` with `aria-pressed` and an accessible name
  ("Show password" / "Hide password"), toggled by keyboard, state announced; defaults to hidden; visibility resets to hidden after each result.
- Status and errors are in an `aria-live="polite"` region (errors `role="alert"`), focus moves to the result or the error, errors are associated with fields via `aria-describedby`/`aria-invalid`.
- Progress: honest indeterminate "Working..." with a cancel button that aborts the request (no fake percentage).
- Result: Download button, file name, "Process another file" that clears the file and every password field.
- 360 px viewport: no horizontal scroll, controls at least 44 px tall, notice and badge visible without horizontal scrolling, fields stack in one column; verified at 360x640 and 320 wide zoom.
- Contrast and focus rings meet WCAG 2.1 AA (project accessibility doc); respects reduced motion.

### 6.2 Protect PDF
- Fields: Password (required), Confirm password (required, must match; mismatch error shown on blur/submit and blocks upload), optional "Owner password for permissions (advanced)" in a disclosure
  with its own confirm field, permission checkboxes (Allow printing / copying text / editing / annotations and form filling).
- Warning, always visible next to the password (not hidden behind hover): "We cannot recover a forgotten password. If you lose it, nobody, including us, can open this file. Keep the original file and write the password down somewhere safe."
- Advisory notice next to the permission checkboxes: "Printing, copying and editing limits are requests that some PDF programs honour and others ignore. They do not stop someone who can open the file from copying it. Only the open password protects the contents."
- Length hint ("8 or more characters recommended; up to 127 bytes") but no strength score and no complexity rules.
- Compatibility note: "Uses AES-256. Very old PDF viewers may not open it."
- Success message: "Your PDF now needs a password to open. The original file on your device is unchanged."

### 6.3 Unlock PDF
- One password field (optional wording: "Password (leave blank if the file opens without one)").
- Explicit statement: "You must know the current password. This tool cannot find, guess or recover passwords."
- Same "cannot recover" reminder as Protect is not needed, replaced by the sentence above.
- Owner-only disclosure per 2.2.2 shown after the server reports it (a distinct success note, or a pre-check response if the implementation classifies first).
- Signed-document note per 2.2.6.

### 6.4 Error copy (exact text; the wrong-password recovery path is mandatory)
- `wrong_password`: "That password did not open this PDF. Check capitals and spaces, then try again. The file is still selected, so you only need to retype the password. We cannot recover a forgotten password." Focus returns to the password field, field content cleared and selected, file kept.
- `password_required`: "This PDF needs a password to open. Enter it above."
- `not_encrypted`: "This PDF has no password, so there is nothing to remove."
- `already_encrypted` (Protect): "This PDF already has a password. Use Unlock PDF to remove it first, then protect it again with a new one." with a link.
- `too_many_attempts`: "Too many attempts. Please wait N minutes before trying again." (N from `Retry-After`).
- `unsupported_encryption`: "This PDF uses certificate-based protection, which these tools do not support."
- Other tools (X1): "This PDF is password-protected. Use Unlock PDF to remove the password first, then try again."
- No message contains the password, stack traces, qpdf output, or server paths.

### 6.5 Accessibility checks (pass/fail)
- Complete both flows by keyboard only (Tab order: file, password fields, show/hide, options, submit, result).
- Screen reader labels verified by Playwright accessibility-tree assertions: each field has a name, the toggle exposes pressed state, errors are announced, the badge text is "Server".
- Automated axe-core scan of both pages and error states: 0 serious/critical violations.

## 7. Measurable definition of done

All of the following are true and evidenced in `docs/PROJECT_STATUS.md` with the actual commands and outputs:
1. Both tools are in the registry and appear in `tools.json` (drift check passes), category PDF, mode "Server", with the D1 text.
2. `backend/Dockerfile` installs a pinned qpdf; `qpdf --version` runs inside the built image; image runs non-root; `docs/DEPENDENCIES.md`, `THIRD_PARTY_NOTICES.md`, SBOM and licence inventory updated and reviewed (qpdf Apache-2.0; no `cryptography` in runtime requirements; any new dependency such as `python-multipart` passes review).
3. Every row of section 5 has an automated test; all AC-P, AC-U, AC-ACC, AC-OP criteria pass; the 30+ meaningful cases per tool guideline is met without duplicates (target at least 30 backend cases per tool).
4. Oracles: pypdf and `qpdf --check`/`--show-encryption` checks are run by the test suite (qpdf tests skipped only when the binary is absent AND CI installs it, so CI never skips them; a skip in CI fails the run).
5. Security tests S3, S4, S6, R1-R3, R7 pass; temp-dir listing is empty after every case; log grep for marker passwords is empty.
6. Rate-limit values documented in `SECURITY.md` and `.env.example`; Nginx config has a dedicated zone for both locations and the existing nginx-config test asserts it.
7. Frontend: Vitest unit tests (password match, byte-length counting, error mapping), Playwright desktop and mobile (Pixel 7 and 360 px) scenarios for happy paths, wrong password then retry without re-selecting the file, mismatch confirm, lockout message; axe scan clean.
8. `ruff`, `ruff format --check`, `mypy --strict`, `tsc --noEmit`, `eslint`, `npm run build`, OpenAPI regenerated and `schema.d.ts` updated, all green; the full existing suites (backend 83+ tests, frontend unit and e2e) still pass.
9. X1: every other PDF tool, server and browser, rejects encrypted input with the Unlock PDF pointer; existing tests updated, not deleted.
10. Docs updated: `docs/TOOLS_PDF.md`, `docs/PROJECT_STATUS.md`, `SECURITY.md` (threat model for these endpoints, advisory-permission statement, guessing-resistance limits), `docs/OPERATIONS.md` (TLS requirement, env vars), `README` tool count.
11. Known limitations are written down (section 8) and nothing is claimed that was not measured. No compression, speed, or "security level" figure is published without a measurement.

## 8. Known limitations to document (honest list)
- Permission flags are advisory (2.1). Owner-only restrictions can be removed by Unlock, and by many other tools.
- Strength depends entirely on the password; offline attacks against a leaked file are unaffected by our rate limits.
- The server temporarily holds the file and password in memory and a 0600 file for the duration of the request; operators with host access during that moment could read them. This is why the tools are labelled Server.
- AES-256 PDF 2.0 needs a recent viewer; AES-128/RC4 inputs may fail to open if the password uses characters outside the legacy PDF encoding (document the observed behaviour from tests).
- Rewriting invalidates digital signatures; document-level features not preserved are listed from AC-ACC5 results.
- Rate limits and lockout counters are per process and reset on restart.

## 9. Explicitly out of scope
- Password recovery, guessing, dictionary or brute-force attacks, hash extraction, "remove owner password without opening" for user-password files, or anything that helps with files the user cannot already open.
- Certificate/public-key encryption, digital signing, signature validation or preservation.
- Form flattening, redaction, metadata editing, re-compression, optimization (separate tools).
- Batch/multi-file protect or unlock, ZIP output, and in-browser (WebAssembly) encryption (possible later; would change the processing-mode claim).
- RC4 or AES-128 as Protect output options.
- Accounts, saved passwords, password managers' integration beyond standard `autocomplete` attributes.

## 10. Open questions needing a product decision
1. **Owner-only PDFs (2.2.2):** this spec lets Unlock remove restrictions from a file that already opens without a password. Confirm that is acceptable. Alternative: refuse them and say "this file opens without a password; its restrictions are advisory", and offer no output.
2. **qpdf is not yet in the image** (finding 1): confirm adding the Debian `qpdf` package (and its apt layer) to the backend image is approved, and whether the base image's qpdf version is acceptable or a newer pinned build is required.
3. **Request format (S2):** adding `python-multipart` (Apache-2.0) for multipart form parsing, versus a custom body frame. Default recommendation: `python-multipart` after licence review.
