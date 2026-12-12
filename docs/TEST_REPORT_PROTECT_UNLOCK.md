# Test report: Protect PDF / Unlock PDF (independent review)

Date: 2026-12-12. Reviewer made no source, test, config or doc changes except this file.
Environment: Windows 11, Python venv at `D:\open_tool_kit\venv`. **qpdf and Docker are not installed.** Every behaviour below that depends on the
real qpdf binary is therefore UNVERIFIED; all live runs used the test stand-in `backend/tests/fakeqpdf.py` (pypdf + cryptography), pointed at via
`OPENTOOLS_QPDF_PATH`. Nothing in this report is evidence that real qpdf behaves as the code assumes.

## 1. Gate results (actual commands, actual results)

| Gate | Command (from `backend/` or `frontend/`) | Result |
|---|---|---|
| ruff | `venv/Scripts/ruff.exe check .` | All checks passed |
| ruff format | `ruff.exe format --check .` | 48 files already formatted |
| mypy | `mypy.exe --strict app tests` | Success, no issues in 43 source files |
| pytest (full) | `python -m pytest -p no:warnings -q -rs` (PYTHONUTF8=1) | 203 collected: **185 passed, 18 skipped, 0 failed**. Skips: 17 `test_lock_qpdf.py` (real qpdf absent) + 1 POSIX file-mode test (`test_lock.py:144`, Windows). The pytest summary line is suppressed by the repo's `-q` default, so counts were taken from the progress dots and the `-rs` skip list and cross-checked against `--collect-only` (203). |
| tsc | `npx tsc -b --noEmit` | exit 0, no output |
| eslint | `npx eslint .` | no output (clean) |
| prettier | `npx prettier --check .` | All matched files use Prettier code style |
| vitest | `npx vitest run` | 47 files, **1061 passed**, 0 failed |
| tools.json drift | `python scripts/export_tools.py --check` | in sync with the registry |
| npm audit | `npm audit --omit=dev` | found 0 vulnerabilities |
| licences (npm) | `npm run licenses` | exit 0 |
| licences (python) | `python scripts/check_licenses.py` | 19 runtime packages checked; 0 need review (python-multipart Apache-2.0) |
| Playwright e2e | not run | needs the 4173/8000 servers which I was told not to touch; see section 6 |

## 2. Security review of password handling

Method: read the code, then ran a live backend (stand-in qpdf) and inspected what the stand-in recorded (it logs its own argv and the content of any
`@argsfile` / `--password-file` it receives), the uvicorn logs, response headers and bodies, and the job directory.

Trace: multipart body is read fully into memory under a streamed size limit (`_read_limited`), parsed by `app/tools/pdf/form.py` (python-multipart),
decoded and validated in `lock.py` (`decode_password`, `check_protect_password`), written by `JobStorage.write_secret` to a random `*.key` file (mode 0600
requested) in the per-job directory, and passed to qpdf as `@<path>` (protect) or `--password-file=<path>` (unlock/verify). The file is shredded after the qpdf call and again in `finally`, and the job dir is removed in `finally`.

Findings (all verified unless marked "by reading"):

- **argv:** 200 qpdf invocations recorded across the probes. Zero contained a password or marker. Shapes were only `--is-encrypted <path>`, `--show-npages <path>`,
  `--password-file=<path> ...`, `@<path>`, `--check`, `--show-encryption`, `--decrypt`. Marker passwords `ZQ9marker-PW-7731`, `pässwörd密码`, `a"b'c`, etc. never appeared in argv.
- **Environment:** by reading `qpdf.py`: env is only `PATH`, `LC_ALL`, and `SYSTEMROOT` on Windows. No secrets. Not observed at runtime.
- **Logs:** uvicorn access/error output (server1..4 .out/.err) and an in-process captured logging handler (DEBUG) contained none of the marker passwords. The request log
  line is `METHOD path -> status rid=` only. Unhandled-exception handler returns a fixed message. No query strings anywhere (browser fetch URLs and my proxy log: `/api/v1/tools/unlock-pdf`, no `?`).
- **Error bodies / headers:** wrong-password body is fixed text plus request id; headers carry no password data; `Content-Disposition` is the fixed `protected.pdf` / `unlocked.pdf`; `Cache-Control: no-store`, `nosniff` present. Client filename (`../../x.pdf`, `résumé 你好.pdf`) is ignored server side (200, fixed name).
- **Job ids/temp names:** random hex; password never used in a name.
- **Cleanup on every path (job directory empty afterwards, verified by listing):** success, wrong password, password_required, not_encrypted, corrupt, bad magic, validation failure, already_encrypted,
  qpdf timeout (504, both endpoints), qpdf crash (exit 139 -> 422, both endpoints), qpdf binary missing (503, both endpoints), non-qpdf binary, client disconnect mid-upload (no job created),
  and client disconnect while qpdf is running (job dir stayed until the worker thread finished, then was removed; I watched it persist ~25 s with a deliberately slow stand-in and then disappear). Not verified: SIGKILL of the whole server (relies on the 30-minute sweeper, by design).
- **Multipart abuse (all rejected with the standard envelope, no stack trace):** duplicate `password` -> 400; unexpected field -> 400; field-name case `Password` -> 400; 5000-char field -> 400;
  no `password` / empty password (protect) -> 400; missing file -> 400 (message says "unexpected form field", slightly misleading); truncated body and empty body -> 400 "No file was sent";
  JSON body, raw `application/pdf` body, `multipart/form-data` with no boundary -> 415; file part with `text/plain` or `multipart/mixed` -> 415; file part with no Content-Type -> accepted (magic bytes still checked);
  password part carrying a `Content-Type` header -> accepted as text. 127-byte password OK, 128 rejected (also with multibyte: 63x"é"+"a" OK, 64x"é" rejected); unlock >256 bytes rejected, 10 000 chars rejected before qpdf.
- **Password edge cases through protect then unlock (stand-in):** quotes, backslashes, internal spaces, `@`, `-`, `#`, `=`, unicode, emoji all round-trip. Leading/trailing space, leading `-`, `@`, `#`, any control char (NUL, CR, LF, TAB, DEL) and NBSP-leading are rejected on Protect by design (400). Unlock accepts leading/trailing space and `-`/`@`/`#` (they go via `--password-file`).
- **Option injection:** the password is never an argv element; in the argsfile it is one whole line and `-`/`@`/`#`-leading values are rejected, as is any leading/trailing whitespace. This is conservative and sound **if** real qpdf's argsfile reader treats each line as one literal argument (see assumptions A5-A7). It cannot be proven here because the stand-in's reader is `str.splitlines()`, not qpdf's.
- **Lockout / rate limit (live, default limits):**
  - 5 wrong passwords -> 422 each; 6th request -> 429 `too_many_attempts`, `Retry-After: 898`; further requests inside the minute -> 429 `rate_limited` (6/min bucket). Locked state also blocks the correct password (expected).
  - A successful unlock does not reset the failed counter (4 wrong... right, wrong, wrong; the next request after the window was 429). Confirmed.
  - File lock: after 10 failures on one file, a brand-new client key gets 429 for 60 minutes on that file. Confirmed.
  - XFF: the peer in my test was loopback, which is in the default `trusted_proxies`, so rotating `X-Forwarded-For` gave a fresh client key each time (5 more guesses per fake address). This is the documented design for a private-range peer. Production: `nginx.conf` sets `X-Forwarded-For $remote_addr` (overwrite) after a realip rewrite that trusts only private ranges, and the Compose backend publishes no port, so a public client cannot spoof it. It is spoofable by anyone who can reach the backend port directly from a private range (LAN, or a published port). Not a defect for the Compose layout; keep `OPENTOOLS_TRUSTED_PROXIES=""` if the port is ever exposed.
  - Fingerprint evasion: see defect D3.
  - By reading, not exercised: the rate-limit middleware reads the **last** duplicate `X-Forwarded-For` header (dict of headers) while `_client()` uses `request.headers.get` (first). Only reachable through a trusted peer; nginx overwrites the header, so not exploitable in the shipped layout.
- **Storage in browser:** after protect/unlock flows, `localStorage` held only `opentools.recent=["unlock-pdf","protect-pdf"]` (tool ids); `sessionStorage`, IndexedDB, cookies, `location.hash/search` all empty; the fetch URLs were `/api/v1/tools/protect-pdf` and `/unlock-pdf` only. Password fields are cleared after success and after "Process another file" (verified: all three fields empty).

No password-leak path was found in the code I could exercise. Residual (by design, spec section 8): the password lives in Python `str`/`bytes` memory and in a 0600 file for the duration of the request; `shred` is best effort on overlay/journalled filesystems.

## 3. Defects, ranked

Severity scale: High = wrong/unsafe behaviour on a main path; Medium = spec violation or confusing failure users will hit; Low = polish.

**No High defects found in what could be tested. The biggest risk is that nothing has run against real qpdf (section 4).**

### Medium

**D1. Server `validation_error` and `processing_error` are shown as "This does not look like a readable PDF".**
Repro: Protect page, choose a PDF, type password `-abcdefgh` (and the same in Confirm), submit. The server returns 400 `validation_error` ("The password must not start with '-', '@' or '#'...");
`lock.ts` maps `validation_error` and `processing_error` to `invalid_pdf`, so the user sees "This does not look like a readable PDF. The file may be damaged..." (screenshot-checked via DOM text).
The user is told to fix the file when the password is the problem, and has no way to learn the rule. Same for a trailing-space password, an owner password equal to the password (blocked client side? not tested), and the server's "password could not be applied safely" verification failure.
Related: the hint text on Protect says "Any password is accepted." which is false for these cases. Fix idea: pass the server message through for `validation_error`, or validate in the client with the same rule.

**D2. Spec requirement not met: no dedicated nginx `limit_req` zone for the two endpoints** (spec R1, definition of done item 6). `frontend/nginx/nginx.conf` only has `zone=api` (10 r/s, burst 40) on `/api/`. Disclosed by the engineer in `PROJECT_STATUS.md`. The in-process limiter (6 per 60 s) is the only password-specific limit and is per-process and reset by restart.

**D3. Per-file lockout (R3) is trivially evaded by changing the file bytes.** Fingerprint is SHA-256 of the whole upload. Repro (live): after the file was locked for 60 minutes, `enc.pdf + b"\n%junkB"` unlocked-attempt got a normal 422 `wrong_password`; each different appended junk gives a fresh fingerprint. Combined with many client addresses the file-level control does nothing; only the per-client lockout remains. Low cost fix idea: fingerprint something stable such as the PDF `/ID` or `/Encrypt` dictionary bytes (needs qpdf/pypdf), or document that R3 only stops accidental repeats. Also note the inverse: anyone holding the same file can lock it for everyone for an hour.

**D4. Dockerfile does not pin qpdf or the base image** (spec section 0/7.2 require a pinned version). `FROM python:3.12-slim` floats across Debian releases and `apt-get install qpdf` takes whatever the repo has. `qpdf --version` is run at build but not asserted. `--password-file` needs a recent qpdf (I believe 10.2 or later; verify), so an older Debian base would break Unlock and verification at runtime with only a generic error. Suggest pinning `FROM python:3.12-slim-bookworm@sha256:...` (or trixie) and a `qpdf=<version>` package pin, plus a build-time `qpdf --help=usage | grep password-file` style check.

### Low

- **D5. Unlock owner-only success message says "The password was removed."** The file never had an open password. Spec 2.2.2/6.3 wants a distinct note ("This file opened without a password but had usage restrictions; saved a copy without them"). The UI cannot tell because the server returns the same 200 for both.
- **D6. `too_many_attempts` text has no duration; Retry-After is not shown** (spec 6.4 wants "wait N minutes"). The user sees: "Too many attempts. Too many requests or wrong passwords were sent from your connection. Please wait a while, then try again later..." For a 15-minute (or 60-minute file) lockout that is vague. It is accurate and does not mislead, and Retry-After is indeed not shown. `rate_limited` shows the same text. (The engineer's concern that the UI does not cover `password_required`, `unsupported_encryption` and `too_many_attempts` is wrong: all three are mapped in `lockMessage`; `password_required` and `too_many_attempts` were seen in the live UI, `unsupported_encryption` only by reading code, since the stand-in cannot produce it.)
- **D7. Focus is lost after a successful result** (`document.activeElement` is `BODY`); spec 6.1 says focus moves to the result. After errors, focus handling is correct (wrong_password and password_required clear the field and focus it; other errors leave focus on the file input).
- **D8. Unlock password field uses `autocomplete="current-password"`**; spec S8 says `autocomplete="off"`. Browsers may offer to save a PDF password as a site login.
- **D9. 360 px layout:** no horizontal scroll (scrollWidth 360), but checkbox labels and the Password/Confirm/Owner labels measure 20 px tall (spec: controls at least 44 px) and the Server notice starts at ~557 px of a 640 px viewport, so it is only partly visible without scrolling (spec D1). Show/hide buttons are fine.
- **D10. Misleading server message:** a multipart body with a password but no `file` part returns "The request contains an unexpected form field." instead of "No file was sent" (cosmetic).
- **D11. Memory:** the whole body is buffered (`_read_limited`), then the parser keeps a bytearray, `bytes(buf)` copies it, and the service writes it again; peak is roughly 3 to 4 times the upload (up to ~200 MB for a 50 MB file, times `max_concurrent_jobs`=2) in addition to qpdf's 1 GB address-space cap. Not measured; no container memory limit is set in `docker-compose.yml`.
- **D12. By reading:** `preexec_fn` is used from worker threads (`asyncio.to_thread`); Python documents that as unsafe with threads (the child does `import resource` between fork and exec). Low probability deadlock risk. Consider importing `resource` at module level or using `prlimit`/a wrapper.
- **D13. Server-side crash or memory-cap kill of qpdf shows as "The PDF could not be processed. It may be damaged."** and a timeout of the whole job shows `timeout` correctly. Acceptable, just imprecise.
- **D14. Usability trade-off:** Protect rejects passwords that start with `-`, `@`, `#` or have edge spaces. Legitimate but unusual; see D1 for how it is communicated.
- Stand-in artefact (not a product defect): on Windows the 1 s job timeout took 4 to 4.6 s to return because the `.cmd` wrapper's grandchild kept the pipe open. On Linux with the real binary the child is killed directly.

## 4. Assumptions about REAL qpdf that this machine could not verify

For each: what the code assumes, what could be wrong, how to verify. Run all of these inside a throwaway container; nothing needs to be installed on the host.

Setup (user's Docker host). Put any small unencrypted PDF in a folder as `plain.pdf`, then:

```
docker run --rm -it -v "$PWD":/w -w /w python:3.12-slim bash
# inside the container:
apt-get update && apt-get install -y --no-install-recommends qpdf && qpdf --version
```

Then run the following inside that shell (each row is one assumption):

| # | Assumption in the code | Check command | Expected by the code |
|---|---|---|---|
| A1 | qpdf is new enough for `--password-file` | `qpdf --version; qpdf --help=usage \| grep -c password-file` | version printed; count >= 1 |
| A2 | `--is-encrypted`: exit 0 if encrypted, 2 if not (also 2 for a damaged file) | `qpdf --is-encrypted plain.pdf; echo $?` ; after step A3 `qpdf --is-encrypted enc.pdf; echo $?` ; `printf '%PDF-1.4\njunk' > bad.pdf; qpdf --is-encrypted bad.pdf; echo $?` | 2 ; 0 ; 2 |
| A3 | `@argsfile` format with R6/AES-256 and these exact option names (`--print=none/full`, `--extract=`, `--assemble=`, `--modify-other=`, `--annotate=`, `--form=`) are accepted for 256 bit | `printf -- '--encrypt\nuserpw1\nownerpw1\n256\n--print=none\n--extract=n\n--assemble=n\n--modify-other=n\n--annotate=n\n--form=n\n--\nplain.pdf\nenc.pdf\n' > args.txt; qpdf @args.txt; echo $?` | exit 0 or 3, no "unrecognized option" |
| A4 | output is R=6 AESv3 and `--show-encryption` text matches `"r = 6"` and `"aesv3"` (lower-cased) | `qpdf --password-file=<(printf userpw1) --show-encryption enc.pdf` | contains `R = 6` and `AESv3` |
| A5 | argsfile: one literal argument per line, NO shell quoting, internal quotes/backslashes/`=`/`@`/`-`/`#` preserved | write passwords `a"b'c`, `a\b\`, `a b  c`, `a@b`, `a-b`, `a#b`, `pässwörd密码` into `args.txt` as the first line after `--encrypt`, then `qpdf --password-file=<(printf '%s' 'THEPW') --check enc.pdf` | exit 0 for each (the password stored equals the typed one) |
| A6 | rejected leading/trailing space, `-`, `@`, `#` really are the dangerous cases; confirm whether qpdf strips whitespace or treats `#` lines as comments and whether `@` inside an argsfile recurses | put ` pw` (leading space), `pw ` (trailing space), `#pw`, `@x` as the password line and test `--check` with the intended password | document the observed behaviour; the code is only safe if it is at least as strict as qpdf |
| A7 | CRLF / empty line handling: qpdf strips a trailing `\r` or keeps it (code rejects control chars so should be moot) | `printf '--encrypt\r\nuserpw\r\n...'` variant | informational |
| A8 | `--password-file` takes the first line, no trailing newline needed, leading/trailing spaces preserved, and non-ASCII bytes pass through unchanged | `qpdf --password-file=<(printf ' pw ') --check enc_space.pdf` (created with a password of ` pw ` via `--password=' pw '`); same for UTF-8 | exit 0 |
| A9 | wrong/blank password: exit code 2 and stderr contains "invalid password" | `qpdf --password=nope --decrypt enc.pdf out.pdf; echo $?` and `qpdf --decrypt enc.pdf out.pdf` | both exit 2, stderr `...: invalid password` |
| A10 | exit code 3 means success-with-warnings, and a damaged-but-recoverable file prints "reconstruct" so the code can refuse it | craft: `head -c 1000 plain.pdf > trunc.pdf; qpdf --show-npages trunc.pdf; echo $?` and `qpdf --check trunc.pdf` | stderr mentions reconstructing the xref; confirms `"reconstruct" in stderr` works (lower-case match) |
| A11 | `--show-npages` prints only the integer on stdout (code uses `isdigit()`) | `qpdf --show-npages plain.pdf \| od -c` | digits + newline only |
| A12 | owner-only file (user password empty): `--decrypt` with no password succeeds, writes an unrestricted copy, and does not refuse because of the restrictions | `qpdf --encrypt "" ownerpw 256 --print=none --extract=n -- plain.pdf owner.pdf; qpdf --decrypt owner.pdf out.pdf; echo $?; qpdf --show-encryption out.pdf` | exit 0 or 3; `File is not encrypted` |
| A13 | typing a wrong (non-empty) password on an owner-only file: does qpdf fall back to the empty user password? The code and spec U6 assume the owner password works; a random wrong string probably yields "invalid password" and counts as a lockout failure | `qpdf --password=zzz --decrypt owner.pdf out.pdf; echo $?` ; `qpdf --password=ownerpw --decrypt owner.pdf out.pdf; echo $?` | record both |
| A14 | unlock verification: `--check` on output exits 0/3, `--show-encryption` prints exactly "File is not encrypted" (code lower-cases and matches `file is not encrypted`) | `qpdf --check out.pdf; echo $?; qpdf --show-encryption out.pdf` | 0/3 ; text present |
| A15 | AES-128, RC4-128, RC4-40 and R5 inputs unlock, and non-ASCII passwords work for them (spec section 8 expects limits) | `qpdf --allow-weak-crypto --encrypt u o 128 --use-aes=y -- plain.pdf a128.pdf` (and `40`, `128 --use-aes=n`, `256 --force-R5`); then `qpdf --password-file=<(printf u) --decrypt a128.pdf out.pdf` ; repeat with `pässwörd` | exit 0/3; record failures for non-ASCII |
| A16 | certificate-encrypted PDFs give stderr containing "unsupported", "pubsec" or "encryption filter" | needs a PubSec-encrypted sample (e.g. produced by Acrobat/openssl); otherwise record qpdf's exact text for an `/Encrypt` dictionary with `/Filter /Adobe.PubSec` hand-edited into a copy | one of the three words appears. The code lumps any stderr containing "unsupported" into the certificate message, so check unrelated "unsupported" warnings do not trigger it |
| A17 | `LC_ALL=C.UTF-8` exists in the slim image and qpdf messages stay English | `LC_ALL=C.UTF-8 qpdf --password=x --decrypt enc.pdf o.pdf` | "invalid password" |
| A18 | rlimits: `RLIMIT_AS` 1024 MB is enough for qpdf on a 50 MB / 1000-page file; `RLIMIT_FSIZE` = 4 x max upload is enough for output | generate a ~50 MB PDF and run protect/unlock through the real API with `OPENTOOLS_JOB_MEMORY_MB=1024`; also a 1000-page file | completes < 120 s, no "damaged" error |
| A19 | `--is-encrypted` / `--check` behaviour on linearized files and on PDFs with more than 2048 bytes after `startxref` (the code's `startxref` tail check rejects those as damaged) | any PDF with a long trailing signature/comment area | informational; likely a false "damaged" for some valid files |
| A20 | R6 output opens in common viewers (Acrobat, Chrome, pdf.js, macOS Preview) and `pypdf` with `cryptography` | open `enc.pdf` with password in each | opens |

Full-system check once qpdf is in the image (this is the one the CI job runs; run it manually once): from `backend/` with qpdf on PATH,
`OPENTOOLS_REQUIRE_QPDF=1 python -m pytest tests/test_lock_qpdf.py -p no:warnings` (expect 17 passed, 0 skipped), and
`docker compose up --build` then `docker compose exec backend sh -c 'qpdf --version; id'` (expect non-root uid 10001), then protect and unlock a real file through `http://localhost:8080`, and run `docker top <backend container>` during a large unlock to confirm no password appears in the command lines.

## 5. Live end-to-end UI run (stand-in qpdf)

Setup: my own backend `uvicorn --factory app.main:create_app --port 8010` (temp dir in scratchpad, `OPENTOOLS_QPDF_PATH` -> stand-in `qpdf.cmd`), my own build `vite build --outDir <scratch>/dist` served on port 4177 by a small proxy script that forwards `/api` to 8010. The Playwright/vite-preview proxy is hard-wired to port 8000, hence the custom script. I started and stopped only my own PIDs. Viewport driven in the built-in browser.

| Scenario | Observed |
|---|---|
| Protect: mismatch confirm | "The passwords do not match." shown on blur, field marked invalid |
| Protect: matching passwords, Enter submits | "Uploading and encrypting..." with Cancel; result "Download résumé 你好-protected.pdf (2.3 KB)" |
| Protect result checked with pypdf (bytes captured from the page blob) | encrypted True; no password -> `FileNotDecryptedError`; wrong password -> 0; right password -> 3 pages, text "Hello page N marker-text" preserved, title preserved; raw bytes contain no plaintext marker. (Stand-in output, not real qpdf.) |
| "Process another file" | focus goes to the file input; all password fields emptied |
| Unlock: wrong password (typed) | alert "That password did not open this PDF. Check capitals and spaces..."; password field cleared and focused; file kept |
| Unlock: right password | "Download enc-unlocked.pdf (1.4 KB)", signature caveat shown |
| Unlock: user-password file, blank password | "This PDF needs a password to open. Enter the password above and try again." field focused |
| Unlock: owner-only file, blank | success, text says "The password was removed" (D5) |
| Unlock: unencrypted file | "This PDF has no password, so there is nothing to remove." plus link "Go to Protect PDF" -> `/tools/protect-pdf` |
| Unlock: corrupt file | "This does not look like a readable PDF. The file may be damaged..." (accurate here; inaccurate for D1) |
| Unlock: 6th request after 5 wrong | "Too many attempts. Too many requests or wrong passwords were sent from your connection. Please wait a while, then try again later..." No Retry-After value shown. |
| Network/storage | only `/api/v1/tools/<id>` URLs; localStorage only `opentools.recent`; no password in any storage, URL, hash or server log |
| Keyboard only (Unlock) | Tab order: skip link, nav, theme, breadcrumb, favourite, file input, password, Show password, then page links; submit is disabled until a file is chosen (by design). Enter in the password field submits. |
| 360 x 640 (Protect) | no horizontal scroll; see D9 for target sizes |
| Cancel while uploading | not exercised |
| Show/Hide toggle behaviour | present with accessible names "Show password", "Show confirm password", "Show owner password"; toggling not exercised beyond the DOM tree |

## 6. Not verified (honest list)

- Anything involving real qpdf (section 4): option names, exit codes, stderr text, argsfile quoting/whitespace rules, `--password-file`, `--show-encryption` format, owner-only decrypt, legacy crypto, certificate files, rlimit adequacy, AC-P1..P6 / AC-U1..U5 against a real encrypted output. All accuracy criteria (AC-ACC) beyond page count/text/title were not measured against real output.
- Docker image build, non-root run, read-only filesystem, `docker top` / `/proc/*/cmdline` secrecy (spec S4/AC-OP2), nginx container behaviour (limit zone, body size, realip chain), TLS.
- `unsupported_encryption` in the UI (only by reading code), Cancel while uploading, Show/Hide toggle state announcements, axe-core scan, Playwright e2e specs (`frontend/e2e/protect-unlock-ui.spec.ts` was not run), mobile Pixel 7 profile.
- Large inputs (50 MB, 1000 pages), concurrency (`client_busy`), 2 concurrent clients, memory use (D11), SIGKILL recovery and the 30-minute sweeper under load.
- X1 (other tools rejecting encrypted input with the Unlock pointer) was not independently exercised beyond the unit tests in the full pytest and vitest runs (which passed).
- Screen-reader behaviour, contrast ratios, reduced-motion.
- Windows temp-dir file modes (0600 is not enforced on NTFS; the test for it is skipped).

## 7. Artefacts

Scratch scripts and logs (not part of the repo): `C:\Users\chana\AppData\Local\Temp\claude\s\330699151563\scratchpad\` (`probe1.py` .. `probe5.py`, `chk1.py`, `serve.py`, `pytest_full.txt`, server logs).
