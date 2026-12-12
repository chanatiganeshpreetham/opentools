# Test report: combined batch D (platform + 15 new tools + UX portal pass + QA bugfixes)

Independent reviewer and tester. Date of run: 2026-12-12. Nothing was fixed, committed, pushed or deployed. Only this file and scratch files
(scripts and outputs under the session scratchpad, `...\scratchpad\rv\`) were written. No credentials were entered. The only password used was a
throwaway test string against my own local backend with the test-only qpdf stand-in.

## 1. Scope and method

Working tree at `main` with all four builders' changes uncommitted (111 changed or new paths). Inputs: `docs/QA_SWEEP.md`, `docs/UX_AUDIT.md`,
`docs/TECH_AUDIT.md`, `docs/GAP_ANALYSIS.md`.

- Gates were run as written below, with real exit codes.
- Playwright: full suite (`desktop` and `mobile` = Pixel 7 projects) against `vite preview` of the `npm run build:image` output on **port 4179**, API
  proxied (via a scratch vite config outside the repo) to my own backend on **port 8015** (`python -m uvicorn app.main:create_app --factory`,
  `OPENTOOLS_TEMP_DIR` scratch, `OPENTOOLS_RATE_LIMIT_ENABLED=false` so the 542-test suite does not hit the 20 writes/minute limit,
  `OPENTOOLS_QPDF_PATH` = the test-only pypdf-based qpdf stand-in in the scratchpad, because real qpdf is not installed). Ports 4173 and 8000 were
  never touched. I stopped only the two listening PIDs on 4179 and 8015.
- Manual checks (sections 4 to 6) used my own Playwright (Chromium) scripts instead of the browser pane, so they are repeatable and log requests;
  values were read from computed styles and the DOM, not from screenshots (two screenshots were used to confirm a defect visually).
- Nginx and Docker are not installed here. The nginx part is a reading of the config plus a Node emulation of routing against the generated
  `dist` (section 3). It is not a substitute for `nginx -t` on the real image.

## 2. Gate results (exact commands, real results)

| Gate | Command (cwd) | Result |
|---|---|---|
| ruff check | `venv/Scripts/ruff.exe check .` (backend) | pass, "All checks passed!" |
| ruff format | `ruff.exe format --check .` (backend) | pass, 48 files already formatted |
| mypy | `mypy.exe --strict app tests` (backend) | pass, no issues in 43 source files |
| pytest | `python -m pytest -p no:warnings -o addopts="" -rs` (backend) | **193 passed, 18 skipped**, 132 s. Skips: 17 `test_lock_qpdf.py` (real qpdf not installed) + 1 POSIX-mode test on Windows. The same run via the repo's default `-q` finished earlier with the same dot pattern (it prints no summary line because `addopts=-q` doubles the quiet flag). No failures, no flakes |
| tools.json drift | `PYTHONPATH=. python scripts/export_tools.py --check` (backend) | pass, "in sync with the registry" (82 tools). Without `PYTHONPATH=.` it fails with `No module named 'app'`; CI sets it |
| tsc | `npx tsc -b --noEmit` (frontend) | pass (exit 0) |
| eslint | `npx eslint .` | pass (exit 0) |
| **prettier** | `npx prettier --check .` | **FAIL**: `frontend/index.html` (the new `<meta name="description" ...>` line is 118 characters and not wrapped). `npm run format` is a CI step, so CI would be red. See defect B1 |
| vitest | `npx vitest run` | pass: **60 files, 1255 tests passed**, 10 s |
| licences (npm) | `npm run licenses` | pass |
| licences (backend) | `python scripts/check_licenses.py` | pass: 19 runtime packages, 0 need review |
| licence texts | `npm run licence-texts` | wrote `DEPENDENCY_LICENSES/npm-production.md` (34 packages); `git status` shows no change to it, so it is up to date |
| npm audit | `npm audit --omit=dev` | pass, 0 vulnerabilities |
| build | `npm run build` (= `tsc -b && vite build`) | pass |
| build:image | `npm run build:image` (default `dist`) | pass. Also run into scratch outDirs with `SITE_URL=https://tools.example.org` and with it unset (section 3) |
| bundle budget | `node scripts/check-bundle-budget.mjs` | pass. gzip: Home 106,680 (budget 115,000); JSON formatter 113,777 (122,000); Hash 113,344 (122,000); Merge PDF 360,496 (395,000); Compress image 123,997 (134,000) |
| compose / CI / deploy.sh syntax | python `yaml.safe_load` on both compose files and `ci.yml`; `bash -n deploy.sh` | all parse. This is not `docker compose config`; compose keys were not validated by Docker |
| dependencies | `git diff --stat -- frontend/package.json frontend/package-lock.json backend/requirements*.txt backend/pyproject.toml` | empty: **no dependency or lockfile changes**. `DEPENDENCIES.md` and `THIRD_PARTY_NOTICES.md` are unchanged and therefore consistent with "no new dependencies" |

Playwright full suite, both projects, 4 workers, 2.7 min: **542 tests: 528 passed, 14 skipped, 0 failed, 0 flaky**.
Skipped (by the specs' own `skip`, not by me): `review-pdf-drive` merge-all-fixtures, `review-xl-drive` xlsx adv/bomb and csv bom (desktop and mobile
each), `review-a11y` touch-target (desktop) and four `review-a11y` checks on mobile, and the `site.spec` keyboard-shortcut test on mobile.
Because nothing failed there was nothing to re-run. Caveat: `vite preview` is not nginx, so the suite says nothing about nginx routing.

## 3. Nginx and SEO review (highest-risk change)

### 3.1 Line-by-line reasoning about `frontend/nginx/nginx.conf`

Nothing here makes nginx refuse to start, as far as reading can show. Items in order of the file:

1. `limit_req_zone`, `limit_req_status`, `types {}` at file top: included inside `http{}` by the stock `conf.d/*.conf` include. Unchanged position.
2. `types { application/javascript mjs; application/manifest+json webmanifest; }`. A second `types` block in the same context is additive. If the
   stock `mime.types` of the current `stable-alpine` already maps `mjs` (newer nginx lists `js mjs` under `text/javascript`) or `webmanifest`,
   nginx logs `[warn] duplicate extension ...` and keeps the earlier mapping. A warning, not an error, and `nginx -t` still succeeds. The `mjs`
   line already existed before this batch (commit 0915e7f), so only the `webmanifest` line is new. If the stock list already has it, the type is
   still right (`application/manifest+json`); if the stock `mjs` is `text/javascript`, the module worker is still served with a JavaScript type.
3. `listen 8080`, `server_name _`, `set_real_ip_from` (10/8, 172.16/12, 192.168/16), `real_ip_header X-Forwarded-For`, `real_ip_recursive off`:
   unchanged. The realip module rewrites `$remote_addr` in the POST_READ phase, earlier than `limit_req`, so `limit_req_zone $binary_remote_addr`
   keys on the client address as the host proxy reports it (the last XFF entry, which the repo's host template sets to `$remote_addr`). Only if
   the host proxy is not in the trusted ranges would every visitor share one key; unchanged from before.
4. gzip block. `gzip_http_version 1.0` is the important fix: a host proxy without `proxy_http_version 1.1` talks HTTP/1.0 and the default `1.1`
   made nginx skip compression. `gzip_proxied any`, `gzip_vary on`, `gzip_min_length 256`, `gzip_comp_level 5` are ordinary. `gzip_types` has
   no duplicates (`text/html` is implicit). gzip also applies to status 404, so the `404.html` body is compressed. Note: `application/json` is
   now compressed on `/api/` responses. They can include job/download tokens, so BREACH-type attacks are theoretically possible; the practical
   risk is low (no secrets reflected with attacker-controlled input) but worth knowing. CI asserts this compression, so it is intended.
5. `absolute_redirect off`: `Location` stays relative (`/about`), so redirects keep the public scheme and host behind the host proxy. Correct.
6. `add_header` inheritance: a location with any `add_header` discards all server-level ones. The `/assets/`, `/pdfjs/` and `= /favicon.svg`
   locations re-add 3 or 4 headers each (no CSP and no Permissions-Policy, as `/assets/` already was before). `location /` repeats all five.
   `/api/` and `= /api/v1/health` have no `add_header`, so they inherit the server's five (verified in section 3.4 by reading). Good.
7. `error_page 404 /404.html;` at server level: an internal redirect that re-enters location matching; `/404.html` matches `location /`, which
   serves the file and keeps status 404 (no `=` in `error_page`). Headers on the 404 response: the five security headers are `always`, so they
   are present. **`Cache-Control "no-cache"` is not `always`, so it is NOT sent on the 404 response** (low defect B6: a browser or CDN may
   heuristically cache a 404 for a path that later exists, for example after a new tool is deployed). `error_page` only handles nginx-generated
   404s: upstream 404s from `/api/` pass through untouched because `proxy_intercept_errors` is off.
8. `location /`: `rewrite ^(/.+)/$ $1 permanent;` then `try_files $uri $uri.html $uri/index.html =404;`.
   - Trailing slash: `/about/` goes 301 to `/about` (relative `Location`, query string preserved by nginx). `/about//` is merged to `/about/`
     (merge_slashes) and takes the same path. No loop: the redirect target has no trailing slash, and `try_files` never redirects back to a slash
     URL. `/` is not rewritten (the regex needs at least two characters).
   - `$uri` for `/` is a directory (name ends in `/`), which hands off to the index module (`index index.html`): this is the same behaviour that
     the old `try_files $uri $uri.html /index.html` relied on, so the home page cannot regress for that reason.
   - `/tools` (a real directory in dist) is not a file, `/tools.html` does not exist, `/tools/index.html` does not exist, so it is a 404. Home and the
     router never link to `/tools` (grep of `to=`/`href=` shows only `/`, `/privacy`, `/help`, `/about` plus `/tools/<id>`), and the React router
     has no `/tools` route, so it was already a Not Found page client-side. Now it also has status 404.
   - `/404` and `/index` style paths: `/404` returns 200 with the 404 shell (noindex), `/index.html` returns the home page: harmless duplicates.
   - The only locations that bypass `location /` are the prefix ones; `/api/` (longest prefix) keeps proxying, with or without a trailing slash,
     and the new `try_files` and the new `rewrite` do not apply to it. `/api` without a slash is a 404 (it was the SPA shell before).
   - Missing `/assets/x.js` or `/pdfjs/x` now gives 404 + the 404 shell (before: 200 + `index.html`, which made a missing chunk look like a
     JavaScript syntax error). Better. A directory URL such as `/assets/` gives 403 (autoindex off), unchanged in kind.
9. Compose and image: `web` gets `tmpfs /tmp:size=192m`, which is the compose list form `path:options` (valid). Memory and cgroup limits,
   log rotation and the `SITE_URL` build arg are standard Compose v2 keys. `memswap_limit` equal to `mem_limit` only prints a warning on
   hosts without swap accounting. Not validated by Docker here.
10. Host template (`deploy/host-nginx.opentools.conf.example`): `proxy_http_version 1.1` and `proxy_set_header Connection ""` only help if the
    owner copies them into the live host server block. The container-side `gzip_http_version 1.0` makes compression work even if the owner does not.

### 3.2 Emulated routing against the generated `dist` (script `rv/emul.mjs`)

What I emulated: location choice (exact `= /api/v1/health`, exact `= /favicon.svg`, longest prefix among `/api/`, `/assets/`, `/pdfjs/`, `/`),
`merge_slashes`, the `rewrite ^(/.+)/$ $1 permanent` in `location /`, `try_files $uri $uri.html $uri/index.html =404` against a case-sensitive
directory listing of `dist`, the index-module hand-off for directory URLs, the `error_page 404 /404.html` internal redirect (with status kept at 404),
and the static handler's behaviour in the prefix locations (301 for a directory without slash, 403 for a directory with slash and no index).
What I could not emulate: real nginx parsing (`nginx -t`), header output, gzip, MIME resolution against the container's `mime.types`, HEAD/POST
handling, `real_ip` and `limit_req`, URL-decoding edge cases (`%2f`, `%00`), and the Alpine file system's behaviour on unusual names.

Results (dist built by `build:image`):

| URL | Emulated result |
|---|---|
| `/` | 200 `index.html` |
| `/about`, `/help`, `/privacy` | 200 `about.html`, `help.html`, `privacy.html` |
| `/tools/merge-pdf`, `/tools/unit-converter` | 200 `tools/<id>.html` |
| `/tools/merge-pdf/`, `/about/`, `/help/` | 301 to the slashless URL |
| `/about//`, `//about` | 301 `/about`, 200 `about.html` |
| `/tools/merge-pdf.html`, `/index.html`, `/about.html` | 200 (duplicates of the canonical URL; canonical tag points at the clean one) |
| `/tools`, `/tools/nope`, `/tools/merge-pdf/extra`, `/nope`, `/docs`, `/.git/config`, `/About` (case), `/tools.html`, `/api` | 404 with `404.html` |
| `/404`, `/404.html` | 200 (the noindex shell) |
| `/robots.txt`, `/sitemap.xml`, `/manifest.webmanifest`, `/favicon.svg`, `/theme-init.js` | 200 |
| `/assets/missing.js`, `/assets` | 404 with `404.html` |
| `/assets/`, `/pdfjs/wasm/` | 403; `/pdfjs/wasm` 301 to `/pdfjs/wasm/` |
| `/pdfjs/wasm/openjpeg.wasm` | 200 (file exists in dist) |
| `/api/`, `/api/v1/tools`, `/api/v1/tools/`, `/api/v1/health`, `/api/v1/jobs/abc/` | proxied to the backend (no rewrite, no `try_files`) |

The URLs in the new CI smoke step (`/ /tools/merge-pdf /tools/json-formatter /about /privacy /robots.txt /sitemap.xml` = 200 and
`/nope /tools/xyz /.git/config /docs /tools /assets/missing.js` = 404, trailing-slash `Location: /about`) all agree with the emulation.

### 3.3 Generated output (`build:image`, scratch outDirs; script `rv/checkdist.mjs`)

Run with `SITE_URL=https://tools.example.org` and with `SITE_URL` unset. Both: **87 HTML files checked** (home, about, help, privacy, 404 and 82 tool pages).

- Every router route has an `.html`: `index`, `about`, `help`, `privacy`, `tools/<id>` for all 82 registry ids, and `404.html`. No missing file.
- Unique `<title>` and `<meta name="description">` on all 86 non-404 pages (zero duplicates); each has `og:title` and `og:description`; one `<title>`
  and at most one canonical per page. Longest description is 154 characters.
- With `SITE_URL`: the canonical and `og:url` equal `https://tools.example.org` + the route on every page (checked per page); the JSON-LD `url` agrees.
  Without it: no canonical, no `og:url`, no `url` in JSON-LD, no `sitemap.xml`, and `robots.txt` has no `Sitemap:` line (no invented domain).
- JSON-LD: 83 blocks (home `WebSite` plus 82 `WebApplication`), all parse with `JSON.parse`, each has `@type`.
- 6 descriptions are truncated with an ellipsis; the ones I read (lorem-ipsum, slug-generator, svg-to-png, compare-pdfs, protect-pdf) all end on a
  whole word, not mid-word. (D4 from the QA sweep is fixed.)
- `404.html` has `<meta name="robots" content="noindex">`, no canonical; no other page has noindex.
- `sitemap.xml` (with `SITE_URL`): 86 URLs = home, about, help, privacy and 82 tools; it does not contain 404. `robots.txt` is
  `User-agent: *`, `Allow: /`, `Disallow: /api/`, plus `Sitemap: https://tools.example.org/sitemap.xml` when set.
- No inline executable scripts in any page; the only inline `<script>` is `application/ld+json` (data, not executed, so the CSP `script-src 'self'`
  does not block it).
- "open-source" claim: absent from every generated HTML page and from `src/`. **One leftover**: `frontend/public/manifest.webmanifest` still says
  "Free, privacy-first, open-source online utilities." The About page was deliberately changed to say MIT licensed with no source link yet, so
  this is an inconsistency (low, B5).
- Escaping of registry text: I ran `generateSeo` on a temporary root with a hostile tool (name, description, privacy and limits notes all set to
  `</script><script>alert(1)</script><img src=x onerror=alert(1)> "q" 'a' & $& $1 --> U+2028 <!--`). Result: no raw `<script>` or `<img>` in the
  output, `<title>`, meta and noscript text are entity-escaped, `$&` and `$1` are kept literally (no regex replacement injection), and the JSON-LD
  block round-trips the exact string through `JSON.parse`. SITE_URL validation rejects paths, credentials and non-http(s) (read in `normaliseSite`).
- A tool id is used as a file path (`tools/${id}.html`) with no sanitising. Ids come from the repo's registry (developer-controlled), so I did
  not count it as a vulnerability, but a malformed id would write outside `dist`.

### 3.4 Verdict

**Safe to deploy, provided the owner runs the two pre-deploy commands in section 7 first.** I found nothing that should make the container fail
to start or deep links 404, but this was not run on real nginx. The one hard-to-see risk class is "something nginx rejects that reading missed",
which `nginx -t` on the built image settles in seconds. The prettier failure (B1) and the stale docs are not deploy risks.

## 4. Re-verification of the QA_SWEEP fixes (built site, Chromium, values from the DOM)

| Defect | Check | Result |
|---|---|---|
| D2 unit converter | Temperature C to F: `1,5` | 34.7 (correct). `1.5` 34.7; `1,234.5` and `1.234,5` both 2254.1; `1,234` refused with "could mean 1.234 or 1234. Write it without the comma."; `1,2,3` "Could not read this number" |
| D3 timestamp note | `2024-02-29T12:00:00Z`, `...+01:00`; and `2024-02-29 12:00:00` | "The offset in the text was used." for the first two; "No offset in the text, so it was read as Asia/Calcutta time." only for the third. Fixed |
| D1 overflow at 360 px | `url-encode`, `json-diff-patch` plus 7 new tools | scrollWidth 360 = viewport on all (was 615 and 375). Fixed |
| D6 JSON 4.68 MB | 70,000-object file via "Or load a file" | output appeared after about 1.4 s, longest main-thread long task 206 ms (was 7.7 s); page says only the first 99,998 of 8,758,707 characters are shown and Copy/Download use the whole result; a "Large input" note appears before formatting. Fixed |
| D15 UUID v7 | 500 values in one click | listed order strictly increasing, 500 unique. Fixed |
| D14 markdown | checkbox names; export heading | checkboxes have `aria-label` "Completed: done item" / "Not completed: open item"; the exported HTML keeps `<h1>`; the on-page preview still demotes to `h3` (page keeps its one `h1`). Fixed |
| D12 drop guard | file drag over heading, body, footer; text drag | `dragover` and `drop` are default-prevented outside the drop zone for files; a plain-text drag is not. Fixed (event level; no physical mouse drag) |
| D16 UUID stale list | count 0 after a list of 5 | **not fixed**: error shows and the old list stays (S4, not claimed as fixed) |
| D19 wording | BMI height 0, UUID count 0, Roman `0` | still shows "Nothing on your device was changed. Try again, or choose a different file." after a typed-text error (S4, unchanged, also on the new tools) |
| D7 Base64 | builder says the default was already standard | not re-tested here |

## 5. New UX flows (360, 768, 1280 px; light and dark)

- Header: below 1024 px a Menu button (71x44) with `aria-expanded`/`aria-controls=primary-nav`; opens with Enter, lists Tools, PDF, Images, Data,
  Text, Developer, Help and the Theme select; choosing Help navigates and closes it (`aria-expanded=false`); Escape closes it and focus returns to
  Menu; Tab from the closed Menu skips the hidden links. At 1280 px the same links are inline. Verified at 360 and 768 and 1280.
- Help page `/help`: one `h1` ("Help and FAQ"), no horizontal scroll at the three widths, loads in both themes.
- Home jobs strip: heading "Common jobs", 10 tiles plus a "More tools" link; every tile href is a real `/tools/<id>` (merge-pdf, optimize-pdf,
  split-pdf, pdf-to-images, images-to-pdf, compress-image, convert-image, protect-pdf, unlock-pdf, resize-image); smallest tile is 79x44 px.
  The category chips show PDF 16, Images 12, Spreadsheets and data 8, Text 6, Developer 40 = 82.
- Keyboard order on Home at 360/768: Skip to content, OpenTools, Menu, search, then the jobs tiles in order; at 1280: Skip, OpenTools, the 7 header
  links, theme select, search, tiles. Every focused element in my walks had an outline or box-shadow (zero "no focus indicator" hits).
- Compress PDF (id `optimize-pdf`): title "Compress PDF", badge "Uploads to our server", ServerBanner sits before the file picker and its Details
  disclosure opens. A real run through my backend: "Done. Before: 1.2 KB. After: 1.0 KB (13% smaller). Image quality was not changed. The new file has
  3 pages and is 1.0 KB." plus Download and Process another file, then a "Next step" block with Protect PDF, Split PDF, Merge PDF links. After the result
  appears keyboard focus is on `body` (not moved to the result), a minor accessibility gap (B8).
- Contrast, computed from rendered text (canvas colour resolution, alpha composited over the ancestor background chain; 4.5:1 normal, 3:1 large):
  Home, Help, About, Merge PDF, Compress PDF empty state, Compare PDFs at 360, 768 and 1280 px in light and dark: **0 failures**; the lowest ratio
  among all text is 7.58:1 light and 8.59:1 dark (slate-600-on-white and its dark mapping). The result state needed separate runs and found the two
  defects below.

### Defects found by the contrast run (real, reproducible)

- **B2 (S3): the "Next step" heading is invisible in dark mode.** `src/components/NextStep.tsx` line 16 uses `text-green-950`, and the dark
  palette in `src/index.css` does not remap `--color-green-950`, while the panel background is remapped (`bg-green-50` to #052e16). Computed: heading colour
  `oklch(0.266 0.065 152.9)` on `rgb(5,46,22)`, contrast **1.00:1** (it is the same colour). Repro: dark scheme, `/tools/optimize-pdf`,
  upload any PDF, press "Upload and compress": the area above the Protect PDF, Split PDF, Merge PDF buttons is blank (screenshot confirmed). It
  shows on every result panel that renders NextStep (also Protect/Unlock via `LockResult`). The links themselves stay readable.
- **B3 (S2): Compare PDFs diff rows are unreadable in dark mode.** `src/tools/ComparePdfs.tsx` lines 214 and 216 use `text-green-950` and `text-red-950`,
  which are also not remapped in the dark palette, on remapped backgrounds `bg-green-100` (#14532d) and `bg-red-100` (#7f1d1d). Measured: added
  rows "+ Only in B changed" **1.64:1**, removed rows "- Only in A" **1.61:1** (six text elements below 4.5:1 in that run). Repro: dark scheme,
  `/tools/compare-pdfs`, load two PDFs with different text, press Compare text. The tool's whole purpose (reading the differences) is lost in dark mode;
  light mode passes. The existing `review-a11y` contrast test only checks empty states, which is why the suite is green.

## 6. Spot tests of new tools (my own expectations; all through the UI of the built site)

15 new tools exist (`bmi-calculator`, `caesar-cipher`, `discount-calculator`, `lorem-ipsum`, `morse-code`, `number-to-words`, `roman-numerals`,
`slug-generator`, `string-escape`, `text-hex-binary`, `timezone-converter`, `tip-calculator`, `image-to-base64`, `svg-to-png`, `compare-pdfs`) plus
QR presets. All 15 and the QR presets were exercised (more than the 12 asked for). Every output matched my independently derived expectation except
the minor items listed.

- **timezone-converter** (UTC input 12:00): 2024-03-09 New York 07:00 -05:00; 2024-03-10 NY 08:00 -04:00 and London 12:00 +00:00; 2024-03-31 London
  13:00 +01:00; 2024-11-03 NY 07:00 -05:00; Kolkata always +05:30, Tokyo +09:00. Nonexistent 02:30 NY on 2024-03-10: message, moved to 03:30 -04:00 (07:30 UTC);
  ambiguous 01:30 NY on 2024-11-03: message, earlier instant 05:30 UTC chosen with a control for the second. All correct.
- **bmi**: 70 kg / 175 cm = 22.9, "Normal range"; height 0 rejected (50 to 272 cm); imperial fields appear.
- **discount**: 80 less 25% = 60.00, save 20.00; plus second 10% = 54.00 (save 26.00); plus 20% tax = 64.80. Correct.
- **tip**: 100 at 18% for 3 people: tip 18.00, total 118.00, each 39.33 or 39.34 with the explanation that one pays 39.34 and two pay 39.33 (sums to 118.00); people 0 rejected.
- **number-to-words**: 0 zero; 100 one hundred; 1001 one thousand one (American) / one thousand and one (British); 1000000 one million; 21 twenty-one; 115 one hundred
  fifteen; -5 minus five; 999,999,999,999 correct; 1.5 and `abc` rejected with specific messages. Minor: ordinal of -5 shows "minus fifth (-5th)" (S4, B9).
- **text-hex-binary**: "Hi é 😀" gives `48 69 20 c3 a9 20 f0 9f 98 80` and the matching 8-bit groups; decode `48 69 c3 a9` gives Hié; odd digit count, `4G`, invalid UTF-8 `ff fe`
  and 15 bits all give specific errors.
- **morse**: SOS `... --- ...`; HELLO WORLD `.... . .-.. .-.. --- / .-- --- .-. .-.. -..`; `A1?` correct; "é" and "Ñ" are reported as left out; decode round trip; `......--` rejected.
- **caesar**: +3 "Hello, World! xyz" gives "Khoor, Zruog! abc"; shift 29 equals 3; -3 and Decode direction restore; 26 identity; ROT13 button gives "Uryyb" and leaves ä and digits; 1.5 rejected.
- **roman**: 4 IV, 9 IX, 14 XIV, 1994 MCMXCIV, 3999 MMMCMXCIX; reverse IV 4, xiv 14; 0, 4000, 3.5, -4 rejected; IIII, IC, VX, MMMM, IVI rejected as non-standard; ABC names the bad letter.
- **slug**: "Héllo Wörld! Ça va? Straße  --  100% Ünï" gives `hello-world-ca-va-strasse-100-uni`; multi-line keeps one slug per line; max length 10 gives `hello` (cut at a word boundary); CJK text in Latin mode gives an empty slug with the note "1 line had nothing left" (a "Keep letters of any script" mode exists).
- **string-escape**: JSON escape of `a"b<NL><TAB>c\ é 😀 <U+0001>` is `a\"b\n\tc\\ é 😀 \u0001`; with ASCII mode `é 😀`; unescape round trip; `\u12` rejected; CSV `"a""b,c"`; SQL `'it''s'` (labelled "formatting only"); JS single-quote escaping.
- **lorem**: same seed gives identical text, a different seed differs, same seed after reload identical; 3 paragraphs = 3; 7 words = 7; 4 sentences = 4; starts with "Lorem ipsum dolor sit amet" when ticked; limits 1 to 200 paragraphs, words 1 to 20000, seed 0 to 4294967295.
- **image-to-base64**: a 78-byte PNG produced `data:image/png;base64,...`; decoding it gives bytes identical to the original file. Reverse direction renders an image; `@@@` rejected with position; a `data:text/html` URI rejected as not an image (no script ran).
- **svg-to-png** with hostile SVGs (12 variants, request log from the browser): script, `onload`/`onclick`, `<image href>`, `xlink:href`, `<use href>`, `@import`, `url()` fills, `<foreignObject><iframe>`, `file:` href, a DOCTYPE with
  entities and `&xxe;` SYSTEM entity: the ones with outside references, foreignObject or internal-subset entities are **refused with a clear message**; scripts and event
  attributes are accepted but stripped from the drawn copy; a PUBLIC DOCTYPE with an external DTD URL and a `data:` image are accepted. **Zero requests left the page for any variant (0 requests to the "pwn" URLs),
  no dialog, no global flag set by SVG script.** A benign SVG with a `<script>` downloaded as `image.png`, valid PNG signature, 100x50.
- **compare-pdfs** (two generated 2-page PDFs): reported "2 lines added, 1 removed, 4 unchanged", removed "Only in A" on A page 1, added "Only in B changed" and "Extra line B" with the right pages. Correct against my construction.
- **QR presets** generated as PNG and decoded with the repo's own QR reader: Wi-Fi with `;`, `:`, `,`, `\`, `"` in the SSID/password decodes to `WIFI:T:WPA;S:My\;Net\:1\,x\\y;P:p\:ss\"word;H:true;;` (correct escaping); `tel:+14155550123` from `+1 (415) 555-0123`; mailto `mailto:a@x.com,b@y.org?subject=Hi%20there%20%26%20you&body=Line1%0D%0ALine2%20100%25`;
  `geo:12.9716,77.5946`; `sms:+14155550123?body=Hello%20there`; vCard 3.0 with `\;` and `\,` escaped. The reader labels all of these "Type: text" except Wi-Fi (cosmetic).

## 7. Security re-check

- Third-party requests: none. Across all my sessions (Home, Help, tool pages, result flows, SVG hostile tests, QR, Compare) the list of requests not
  to `127.0.0.1:4179` was empty. Source grep: the only `fetch` is `src/api/client.ts` (same-origin `/api`); no `sendBeacon`, `WebSocket` or `XMLHttpRequest`; the `http(s)://` strings in `src`
  are comments, placeholders or validation code.
- SVG tool: see section 6 (cannot execute script or fetch resources; verified with the request log).
- Password flows: `lockUi.tsx` diff is copy and layout only (ServerBanner, NextStep); no backend code changed except `registry.py` (metadata). The repo's
  e2e `protect-unlock-ui.spec.ts` passed (25 matching result lines). API round trip against my local backend with the **test-only qpdf stand-in**: protect = 200, output
  encrypted; unlock with the right password = 200, 3 pages, text "Hello world", not encrypted; wrong password = 422 `wrong_password`; the job directory
  was empty afterwards; the test password does not appear in the backend's stdout or stderr. **Skipped:** anything against the real qpdf binary (not installed; 17 pytest
  skips), so AES-256 output properties are verified only by the earlier QA sweep on the live site.
- CSP: the `Content-Security-Policy` string in `nginx.conf` is byte-identical to the previous version (diff shows no change on those lines); `index.html` has no meta CSP. Generated pages add only
  `application/ld+json` data blocks.
- localStorage keys: `opentools.favorites`, `opentools.recent`, `opentools.theme` only; same as HEAD, no new keys.
- Headers: the new `/pdfjs/` and `favicon.svg` locations have no CSP/Permissions-Policy, like `/assets/` before. Worker scripts take their CSP from their own response, which is the QA sweep's D9(b) (still open, not part of this batch).

## 8. Defects, ranked

| # | Sev | Defect | Reproduction |
|---|---|---|---|
| B3 | S2 | Compare PDFs diff text is unreadable in dark mode (1.6:1) because `text-green-950`/`text-red-950` are not remapped in the dark palette | section 5 |
| B1 | S3 (CI blocker) | `npm run format` (prettier --check) fails on `frontend/index.html`; CI `frontend` job would fail | `cd frontend; npx prettier --check .` shows `index.html`; the new description meta tag is one 118-char line. `seo.ts` regexes tolerate the wrapped form, so running `prettier --write index.html` is safe |
| B2 | S3 | "Next step" heading invisible in dark mode (1.00:1) on every result panel | section 5 |
| B4 | S3 | `docs/PROJECT_STATUS.md` (required by CLAUDE.md section 2) was not updated for this batch, and `docs/OPERATIONS.md` line 10 still says "64 of the 67 tools" (now 79 of 82 run in the browser). Reports exist in `TECH_AUDIT.md`, `SITE_UX.md`, `TOOLS_*.md` | `git status` shows `PROJECT_STATUS.md` unmodified |
| B5 | S4 | `public/manifest.webmanifest` still says "open-source" while About and meta were deliberately de-claimed | `grep -rn open-source frontend/public` |
| B6 | S4 | `Cache-Control "no-cache"` in `location /` lacks `always`, so the real-404 responses carry no Cache-Control | read `nginx.conf` line 119; check with `curl -I /nope` |
| B7 | S4 | Stray file `backend/--check` (OpenAPI JSON written by running `export_openapi.py --check`, which has no argument handling); `backend/--help` is an older stray file that is already tracked | `git status`, `git ls-files backend`. Delete both before committing; consider arg handling in `export_openapi.py` |
| B8 | S4 | After a successful server job, keyboard focus stays on `body`, not on the result | flow in section 5; WCAG focus management suggestion |
| B9 | S4 | Number-to-words gives "minus fifth (-5th)" for a negative ordinal | `/tools/number-to-words`, `-5` |
| B10 | S4 | Carried over from QA: D16 (stale UUID list after invalid count) and D19 (misleading "Nothing on your device was changed... choose a different file" after text-input errors) are still present and now appear on the new tools too | section 4 |
| B11 | Info | QR reader labels `tel:`, `mailto:`, `geo:`, `sms:`, vCard payloads "Type: text" | read a generated mailto QR |

No S1 found. No failing backend or unit test. No new dependency.

## 9. Nginx risk assessment and deploy checklist

Risk: the change set rewrites routing for the whole site (unknown paths, deep links, trailing slashes, error pages). My reasoning and emulation say it works, but the real container
has not been started with it. The mitigations are cheap and mostly automatic (container healthcheck, `deploy.sh` health check, CI smoke step). Highest-impact failure modes if I am wrong:

1. nginx refuses the config (all pages down): caught by `nginx -t` before deploy.
2. A route has no generated `.html` (deep link 404): the build fails if the router has a shape `seo.ts` does not know (by design); verified 87/87 files exist.
3. The host proxy keeps talking HTTP/1.0 and compression is off: container side now compresses anyway; verify with curl below.

### Before deploy (on the server, in the repo checkout)

```
docker compose -f docker-compose.prod.yml build                      # or: docker compose build (local compose); uses SITE_URL from the environment
docker run --rm <web-image> nginx -t                                  # expect "syntax is ok" and "test is successful"; a "duplicate extension" [warn] is harmless
docker run --rm <web-image> ls /usr/share/nginx/html /usr/share/nginx/html/tools | head -20   # 404.html, about.html, help.html, privacy.html, tools/*.html present
docker run --rm <web-image> cat /usr/share/nginx/html/sitemap.xml | head -5                    # only if SITE_URL was set at build time
docker compose -f docker-compose.prod.yml config > /dev/null         # validates the new compose keys (mem_limit, pids_limit, tmpfs size, x-logging)
```

Set `DEPLOY_DOMAIN` (or `SITE_URL`) before `./deploy.sh`; otherwise the build has no sitemap and no canonical tags. Remember the host server block still needs `proxy_http_version 1.1;` and `proxy_set_header Connection "";` (and, optionally, HSTS and `server_tokens off`) from `docs/OPERATIONS.md`, then `sudo nginx -t && sudo systemctl reload nginx`.

### After deploy (replace `$H` with the public origin or `http://127.0.0.1:<port>`)

```
curl -sI $H/ | head -20                                              # 200, five security headers, cache-control: no-cache
curl -s -o /dev/null -w '%{http_code}\n' $H/tools/merge-pdf $H/about $H/help $H/privacy $H/tools/json-formatter    # 200 each
curl -s -o /dev/null -w '%{http_code}\n' $H/nope $H/tools/xyz $H/tools $H/.git/config $H/assets/missing.js           # 404 each
curl -s $H/nope | grep -c 'name="robots" content="noindex"'          # 1
curl -sI $H/nope | grep -i '^x-content-type-options\|^content-security-policy'   # security headers present on the 404
curl -sI $H/about/ | grep -i '^location'                             # location: /about  (relative, no http://host:8080)
curl -s $H/tools/merge-pdf | grep -o '<link rel="canonical"[^>]*>\|<title>[^<]*</title>'   # per-route title and canonical
curl -s $H/sitemap.xml | head -5; curl -s $H/robots.txt              # sitemap with absolute https URLs; robots has Sitemap line
curl -sI $H/manifest.webmanifest | grep -i content-type              # application/manifest+json
curl -sI $H/pdfjs/wasm/openjpeg.wasm | grep -i 'content-type\|cache-control'    # application/wasm, public, max-age=86400
js=$(curl -s $H/ | grep -o '/assets/index-[^"]*\.js' | head -1)
curl -s -o /dev/null -D - -H 'Accept-Encoding: gzip' $H$js | grep -i 'content-encoding\|vary\|cache-control'   # gzip, Vary: Accept-Encoding, ONE cache-control (immutable)
curl -s -o /dev/null -D - -H 'Accept-Encoding: gzip' $H/api/v1/tools | grep -i content-encoding                # gzip
curl -s $H/api/v1/health                                             # {"status":"ok"} (not rate limited)
docker compose -f docker-compose.prod.yml ps                         # both services healthy
docker stats --no-stream                                             # memory under the new limits (1536m backend, 320m web)
docker compose -f docker-compose.prod.yml logs web | grep -i 'warn\|emerg\|error'   # note any [warn]
```

Also open the site in a browser, run one backend tool (Compress PDF) and one PDF-to-images conversion (needs the pdf.js `.mjs` worker with a JavaScript type).

### Rollback plan

`deploy.sh` keeps the previous image versions (`DEPLOY_KEEP_VERSIONS`, default 3) and tags images per release. To roll back: set `DEPLOY_VERSION` to the previous tag and `docker compose -f docker-compose.prod.yml up -d` (or `git checkout <previous commit> && ./deploy.sh`). If only the nginx routing is wrong and the owner needs an immediate fix, replacing `try_files $uri $uri.html $uri/index.html =404;` with `try_files $uri $uri.html /index.html;` and deleting the `error_page 404` line restores the old behaviour (all unknown URLs serve the app shell with 200). If compression through the host proxy misbehaves, remove the added `proxy_http_version 1.1` and `Connection ""` lines in the host server block and reload.

## 10. Not verified

- The real nginx (`nginx -t`, header output, MIME resolution against the stable-alpine `mime.types`, gzip, `real_ip`, `limit_req`) and Docker builds/healthchecks/limits: not installed here. Emulation and reading only.
- Real qpdf: not installed; 17 backend tests skipped; protect/unlock verified only with the test stand-in (and by the earlier live QA sweep).
- Behaviour behind the live host reverse proxy (HTTP/1.0 versus 1.1, TLS, HSTS).
- Memory/CPU limits under load (builder says not load-tested; I did not either).
- Firefox and Safari; only Chromium (Desktop and Pixel 7 profiles). Physical touch and an actual drag-and-drop of a file outside the zone (event-level check only).
- The first-use network fetch of pdf.js chunks (QA D11) and offline behaviour.
- Screen-reader output; I checked names, labels and focus order only.
- Printing, very slow devices, files at the stated limits for the new tools (SVG at 5 MB, 16384 px side).
- Real SITE_URL effects in search consoles; JSON-LD was checked for validity as JSON and structure, not through a schema validator.
- The PWA/offline items, brotli, HSTS and `server_tokens` (host-level, not applied by this batch).
- I did not read the full text of every per-tool doc; I checked that no dependency changed (so `DEPENDENCIES.md` and `THIRD_PARTY_NOTICES.md` remain accurate), the tool counts, the QA-fix claims and the new-tool behaviours against the docs' statements.
