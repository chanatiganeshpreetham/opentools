# QA sweep of the live site (independent reviewer)

Date: 2026-12-12. Target: https://opentools.crasenimpharma.in (67 tools from `GET /api/v1/tools`: 64 browser, 3 backend).
Reviewer fixed nothing and changed no repo file except this one. Nothing was committed, pushed or deployed.
Prior work read first: `CLAUDE.md`, `docs/PROJECT_STATUS.md`, `docs/TEST_REPORT_PHASE6.md`, `docs/TEST_REPORT_PROTECT_UNLOCK.md`.
The Protect/Unlock report listed every real-qpdf behaviour as unverified; section 4 below is the first live check of those three server tools.

## 1. Scope and method

- Browser: the Claude desktop built-in browser (Chromium). Only Chromium was used.
- Per-page audit (task 1): a script in the page looped over all 67 ids, navigated client-side (history API) to `/tools/<id>` and recorded:
  h1 count, `document.title`, meta description, horizontal scroll (`scrollWidth > clientWidth`), clipped or off-screen elements, the processing-mode line,
  breadcrumb links, related links, unlabeled controls, interactive targets under 24 px, failed resource requests (`responseStatus >= 400`), `console.error/warn`,
  `error` and `unhandledrejection` events, and whether the section has a keyboard-focusable control. Run at 1280 px and at 360 px (viewport emulation).
- Contrast scan (task 3): every text node of every tool page in empty state, in light and dark theme, WCAG 2.x ratios computed from rendered colours.
- Functional smoke tests (task 2): inputs were generated in the page (hand-built PDFs, canvas PNG/JPEG, a hand-built JPEG with EXIF and GPS), fed through the real
  file input / textarea, and the downloaded blobs (captured from `URL.createObjectURL`) were decoded and checked (PDF page order, MediaBox, /Rotate, labels;
  image dimensions, signatures and pixels; ZIP entry names; JPEG scan bytes). Server tools were driven both by curl and once through the UI.
- Cross-cutting (task 3) and large-file/usability probes (task 4): curl for headers and content types, in-page timing with a 20 ms ticker to measure main-thread stalls.
- Server requests made: protect 2 (1 curl, 1 UI), unlock 4 (curl: 1 wrong, 1 correct; UI: 1 wrong, 1 correct), optimize 3 (valid, non-PDF, empty). All with a 3 KB generated PDF and a throwaway password. No limit was approached (2 wrong unlock attempts in total against a lockout of 5).
- No real credentials were entered anywhere.

Caveat on the 1280 px pass: its first script's "wait for page" logic could finish on the previous page's h1. One page (`qr-generator`) was therefore recorded with the wrong
content in that pass. It was re-checked in the 360 px pass (clean) and by driving it functionally at 1280 px (works). All other 66 pages at 1280 px had consistent h1/title/description.

## 2. Counts

| Item | Result |
|---|---|
| Tool pages audited | 67 of 67, at 360 px and at 1280 px (134 page audits) plus home, `/tools/<unknown>` and a deep 404 |
| Pages with exactly one h1, a tool-specific title, a meta description, a processing-mode line, breadcrumbs and related links | 67 of 67 (both widths) |
| Console errors / warnings, failed requests, third-party requests during the audit | 0 / 0 / 0 (the one 422 logged was the deliberate wrong-password unlock) |
| Pages with horizontal scroll at 360 px | 2 (`url-encode`, `json-diff-patch`) |
| Pages with horizontal scroll at 1280 px | 0 |
| Pages with a keyboard-focusable primary control | 67 of 67 at 360 px (Tab walk checked in detail on `uuid-generator`) |
| Contrast failures in empty state, light and dark | 0 on 67 pages (empty state only; results panels not scanned) |
| Tools smoke-tested with real inputs and verified output | 34 (33 through the UI, `optimize-pdf` through the API only) |
| Smoke tests with correct output | 34 of 34 |
| Smoke tests that exposed a defect (output right, behaviour wrong) | 4 (`unit-converter`, `timestamp-converter`, `json-formatter` at large size, `base64` default) plus layout defects on `url-encode` and `json-diff-patch` |
| Invalid/empty input tried | every smoke-tested tool except `exif-viewer` (non-image), `qr-generator` (empty text), `optimize-pdf` UI |

## 3. Per-tool table (smoke tests)

PASS = output decoded and correct, and the invalid/empty case handled with a message. Notes list defects by ID from section 5.

| Tool | Valid input check | Invalid / empty | Result |
|---|---|---|---|
| merge-pdf | B+A reordered: 5 pages, order B1 B2 B3 A1 A2, MediaBox 612x792 and 842x595 kept; 3 files by simulated drop OK; 2 x 20 MB PDFs merged in 0.5 s | text file in .pdf, empty file, single file, .txt rejected with messages | PASS (D13) |
| split-pdf | "3,1" single output: B3,B1; ranges "1-2,3" gave a ZIP with `B-part-1-pages-1-2.pdf`, `B-part-2-pages-3.pdf` | `5-2`, `0`, `abc`, empty rejected | PASS |
| rotate-pdf | all pages +90 -> /Rotate 90 on 3 pages; page 2 only +180 -> /Rotate 180 on page 2 only | page 9 of 3 rejected | PASS |
| reorder-pdf | "3,1,2" -> B3,B1,B2 | duplicates rejected | PASS |
| delete-pdf-pages | delete 2 -> B1,B3 | delete all 3 pages refused | PASS |
| pdf-to-images | 3 pages at 150 DPI: ZIP of 3 PNG, 1275x1651, 1755x1240 (landscape), 1275x1651; page has dark text pixels | not tested (see not-verified) | PASS (D11: 9.85 s cold, 1.56 s warm) |
| images-to-pdf | wide PNG + tall JPEG: 2 pages A4 landscape then A4 portrait, 2 image XObjects | not tested | PASS |
| compress-image | PNG -> JPEG: 3.8 KB from 32 KB, 300x200; a 6000x4500 56.4 MB PNG -> 10.6 MB in 8.0 s, main-thread stall 0.35 s | n/a | PASS |
| resize-image | 300x200 with width 150 -> 150x100 PNG | width 0 rejected | PASS |
| crop-image | (10,20,100,50) -> 100x50, first and last pixel equal the source pixels | area outside the image rejected | PASS |
| convert-image | PNG -> JPEG, signature FFD8, 300x200 | non-image named .png rejected per file | PASS |
| remove-image-metadata (EXIF removal) | EXIF+GPS JPEG -> no Exif segment, no "QAcam", scan data byte-identical, 160x120 | n/a | PASS |
| exif-viewer | make and GPS read; page converts 12/58/30 N, 77/35/0 E to 12.975000, 77.583333 (correct) | not tested | PASS |
| json-formatter | pretty, minified, sorted keys all correct; big integer warned about | trailing comma: line/column error; empty: neutral | PASS (D6) |
| json-to-csv | quoting, comma, embedded newline, nested key `tags.x`, column union all correct | non-array object handled with note; invalid JSON message | PASS (D17) |
| csv-to-json | quoted comma, doubled quotes, empty cell; typed mode keeps `1.50` and `1e3` as text, converts ids | empty input neutral | PASS |
| base64 | UTF-8 round trip incl. CJK and emoji; standard and URL-safe alphabets, padding option | `@` rejected with position; empty neutral | PASS (D7) |
| url-encode | component, whole URL, form modes; decode | bad `%` sequence message | PASS (D1 at 360 px) |
| uuid-generator | v4 and v7 format/version/variant regexes pass; 1000 unique | 0 and 5000 rejected | PASS (D15, D16) |
| hash-generator | SHA-256 of "abc" matches the known vector; 45 MB file hashed in 0.26 s | empty text neutral | PASS |
| text-diff | add/remove/unchanged counts and unified diff correct | empty and identical texts handled | PASS |
| qr-generator + qr-reader | PNG (5.4 KB) and SVG downloaded; PNG re-read by qr-reader gave the exact text `https://example.com/?q=ünï` | 500 zero bytes named .png: "could not be read as an image" | PASS |
| password-generator | 24 chars x 3, strength "about 142 bits" (24 x log2 62 = 142.9, correct) | none selected, length 0 and 300 rejected | PASS |
| text-case-converter | upper/lower/title/sentence/camel/pascal/snake/kebab/constant; `getHTTPResponse` -> `getHttpResponseCode` | n/a | PASS |
| word-counter | counts match a manual count (67 characters, 12 words, 3 sentences, 2 paragraphs) | empty gives zeros | PASS |
| unit-converter | 100 C = 212 F; -40 = -40; 1500 MB = 1.5 GB; 1 in = 2.54 cm; exact fractions shown | `abc`, empty, below absolute zero rejected | PASS but D2 |
| color-converter | #ff8800 -> hsl(32 100% 50%), contrast 2.39:1 against white | `notacolour` rejected (names like "red" not accepted by design) | PASS |
| timestamp-converter | seconds and ms auto-detected; ISO with Z and +01:00 converted correctly | `2023-02-30`, `abc` rejected | PASS but D3 |
| regex-tester | named + numbered groups, positions; `(a+)+$` on 40 a's + `!` stopped after 2 s, tab stayed responsive | `(unclosed` error message | PASS |
| markdown-preview | `javascript:` link stripped, `<script>` removed, `<img onerror>` blocked, table and fenced code kept | n/a | PASS (D14) |
| protect-pdf | curl and UI: output has `/Encrypt`, `/V 5 /R 6` (AES-256), original text not present in clear; unlock round trip restores 3 pages of text | mismatched confirmation blocked client-side | PASS |
| unlock-pdf | curl and UI: correct password -> no `/Encrypt`, 3 pages, text intact; wrong password -> 422 `wrong_password` | wrong password message, field cleared, file kept | PASS |
| optimize-pdf (API only) | 3-page PDF -> 3 pages, same text, 2068 B from 2254 B | non-PDF body -> 415 `unsupported_format`; empty body -> 400 | PASS |

The other 33 tools were audited at page level (section 2) but not functionally exercised: all spreadsheet tools (8), `json-diff-patch`, `json-path-query`, `data-format-converter`, `csv-statistics`,
`cron-explainer`, `date-calculator`, `loan-calculator`, `percentage-calculator`, `number-base-converter`, `hmac-generator`, `jwt-decoder`, `html-entities`, `unicode-inspector`, `find-replace`,
`line-tools`, `file-checksum`, `favicon-maker`, `image-palette`, `rotate-flip-image`, `watermark-image`, `crop-pdf`, `pdf-extract-text`, `pdf-metadata`, `pdf-page-numbers`, `pdf-watermark`.

## 4. Cross-cutting results

Security headers (curl):
- HTML, tool pages, `/pdfjs/*`, `/favicon.svg`, `/manifest.webmanifest`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, CSP (`default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`).
- `/assets/*` (JS, CSS, workers): nosniff, X-Frame-Options and Referrer-Policy only. No CSP, no Permissions-Policy (D9).
- API: nosniff, DENY, no-referrer, CORP same-origin, `default-src 'none'` CSP, `Cache-Control: no-store`, request id. Headers are duplicated (lower-case from the app and Title-Case from Nginx), cosmetic. CORS: no `Access-Control-Allow-Origin` for a foreign Origin; preflight answered 400.
- No `Strict-Transport-Security` on any response (D9). `Server: nginx/1.18.0 (Ubuntu)` discloses the version. HTTP -> HTTPS returns 301.

Content types and caching:
- All 89 JS chunks referenced by the entry bundle: `application/javascript`, `Cache-Control: max-age=31536000` + `public, immutable` (two headers). Workers (`data.worker`, `regex.worker`, both `pdf.worker.min` .js and .mjs): `application/javascript`. CSS `text/css`. `*.wasm` (jbig2, qcms_bg, quickjs-eval, openjpeg): `application/wasm`. Gzip is applied.
- `/manifest.webmanifest`: `application/octet-stream` (D10). `.bcmap`, `.pfb`, `.ttf`, `.icc`: `application/octet-stream` (harmless).
- `/pdfjs/*`, HTML, favicon, manifest: `Cache-Control: no-cache` (always revalidated; ETag present).
- The deployed `index-DZK3f6E7.js` differs from the local `frontend/dist` (stale local build), so only live files were tested.

SPA and routing:
- Deep links work and are pre-rendered per tool (`/tools/json-formatter` returns its own `<title>` and description in the raw HTML). `/tools/x/` (trailing slash) returns 200.
- Unknown routes show a proper in-app "Page not found" / "Tool not found" page, but the HTTP status is 200 and there is no `noindex` (D8). `/sitemap.xml`, `/favicon.ico`, `/.env`, `/.git/config` all return the index HTML with 200 (nothing is leaked, but no sitemap exists and browsers get HTML for `/favicon.ico`) (D8). Unknown `/assets/x.js` correctly returns 404.
- Back/forward: from `/?cat=pdf` into Merge PDF and back restored the filtered list (15 cards). Refresh on a tool page works (pre-rendered) and resets inputs (expected). Titles update per route.
- Favourites and "Recently used" persist across a full reload (`opentools.favorites`, `opentools.recent`, capped at 6 recents); theme persists (`opentools.theme`, `system|light|dark`). The reviewer removed the keys it created.
- Dark mode: no contrast failure on 67 pages in empty state; one screenshot (text diff with results) looks consistent.
- No service worker is registered (so a reload while offline cannot work). See D11 for tools that fetch code only when the button is pressed.

Large and hostile inputs in browser-only tools (the tab never crashed):
- 45 MB random file, hash generator: 0.26 s, no visible stall.
- 2 x 20 MB PDFs, merge: added in 0.26 s, merged in 0.52 s, 40 pages, 40.0 MB output.
- 6000x4500 56.4 MB PNG, compress: 8.0 s, longest main-thread stall 0.35 s (work is off the main thread).
- 20.6 MB JSON in the JSON formatter: refused instantly with "limit about 5 MB". 4.64 MB JSON (inside that limit): 7.7 s with the whole page frozen (D6).

## 5. Defects, ranked by severity

Scale: S1 data loss or security hole; S2 wrong or misleading result for plausible input; S3 notable usability, layout, SEO or hardening gap; S4 minor.
No S1 found.

### S2

**D2. Unit converter silently reads `1,5` as 15.**
Steps: `/tools/unit-converter`, Quantity Temperature, From C, To F, type `1,5` in Value. Result `59` (= 15 C). 1.5 C would be 34.7 F. No notice that the comma was treated as a thousands separator.
Anyone who types a decimal comma (most of Europe, much of Latin America) gets a wrong answer with no warning. Fix idea: reject ambiguous `d,d` input or show an interpretation note.

### S3

**D1. `url-encode` and `json-diff-patch` overflow horizontally at 360 px.**
Steps: set a 360 px viewport, open `/tools/url-encode` (a `<select>` with the long option "Component (JavaScript encodeURIComponent...)" forces the page to 615 px; screenshot confirms the control is cut off at the right edge) and `/tools/json-diff-patch` (a `<select>` with "Compare two documents and..." pushes scrollWidth to 375 px). No other page overflowed at 360 px.

**D3. Timestamp converter shows a false note for inputs that have an offset.**
Steps: `/tools/timestamp-converter`, enter `2024-02-29T12:00:00Z` or `2024-02-29T12:00:00+01:00`. The note reads "No offset in the text, so it was read as Asia/Calcutta time." The converted values are correct (12:00 UTC and 11:00 UTC), so only the message is wrong, but it tells the user the opposite of what happened.

**D6. A JSON file inside the stated 5 MB limit freezes the tab for about 7.7 s with no progress indication.**
Steps: `/tools/json-formatter`, load a 4.64 MB JSON array (70,000 small objects) through "Or load a file". Measured longest main-thread stall 7,703 ms; formatted output was 8.75 MB in the textarea. Larger files are refused cleanly. Consider a lower limit, a worker, or a "working" state.

**D7. Base64 "Text -> Base64" defaults to the URL-safe alphabet with no padding.**
Steps: `/tools/base64`, type `Héllo, 世界 😀 ~?>`. Output `SMOpbGxvLCDkuJbnlYwg8J-YgCB-Pz4` (uses `-` and `_`, no `=`). Standard Base64 is `...8J+YgCB+Pz4=`. The option exists but the default surprises people pasting into systems that expect standard Base64. (Decoding accepts both alphabets, which is good.)

**D8. Unknown URLs return HTTP 200 and no sitemap exists.**
Steps: `curl -I https://opentools.crasenimpharma.in/nonexistent` -> 200 `text/html`. Same for `/sitemap.xml`, `/favicon.ico`, `/.env`, `/.git/config` (all serve the index page). The in-app 404 page is good, but crawlers see a soft 404, and `robots.txt` has no sitemap line.

**D9. Hardening gaps in response headers.**
(a) No `Strict-Transport-Security` header on any response. (b) `/assets/*` responses, including `data.worker`, `regex.worker` and `pdf.worker`, carry no CSP; a worker takes its CSP from its own response, so the page CSP is not applied to worker code. (c) `Server: nginx/1.18.0 (Ubuntu)` version is exposed. Compare `curl -sI https://opentools.crasenimpharma.in/assets/index-DZK3f6E7.js` with the same command on `/`.

**D12. Dropping a file outside the drop zone is not handled.**
Steps: on `/tools/merge-pdf` dispatch `dragover`/`drop` with a file on the page heading. `defaultPrevented` is false for both events (true inside the zone). In a real browser this means a missed drop opens the file in the tab and discards the user's work. Evidence is the event result, I did not perform a physical mouse drag. Pasting an image or file from the clipboard (e.g. a screenshot into Compress images, QR reader, Merge) is also not supported (paste event with a file added nothing).

### S4

- **D4. Meta descriptions of `optimize-pdf`, `protect-pdf`, `unlock-pdf` are cut mid-word at 160 characters** (e.g. ends "...some PDF programs ignor"). `curl -s https://opentools.crasenimpharma.in/tools/protect-pdf | grep description`.
- **D5. `qr-reader` description repeats itself**: "Nothing is uploaded. Runs in your browser; nothing is uploaded."
- **D10. `manifest.webmanifest` is served as `application/octet-stream`** (should be `application/manifest+json`); the manifest has only an SVG icon and `"display": "browser"`, so the site is not installable.
- **D11. First use of PDF to images is slow and needs the network at click time.** Cold run 9.85 s for a 3-page PDF at 150 DPI (warm 1.56 s). On clicking Convert the page fetches `render-*.js` and both `pdf.worker.min-*.js` (443 KB) and `pdf.worker.min-*.mjs` (1.27 MB). `regex-tester` fetches `regex.worker-*.js` on first use. Merge PDF made no request after load. With no service worker, going offline after the page loads breaks these tools and any reload. I did not switch the browser offline (no tool for it); this is derived from the request log.
- **D13. Merge PDF messages**: a plain text file renamed `.pdf` is reported as "looks incomplete (it may have been cut off during download)"; the rejection of a `.txt` shows the raw MIME list "Accepted formats: application/pdf,.pdf."
- **D14. Markdown preview**: the exported/copy HTML demotes headings (`# Title` becomes `<h3>`), and the rendered task-list checkboxes have no accessible name (`<input type=checkbox disabled>` without label).
- **D15. UUID v7 values created in the same millisecond are not in order** (4 generated together: `...-7e9`, `...-7a89`, `...-7f9f`, `...-7707`), while the page says v7 values "sort by creation time". True only at millisecond resolution.
- **D16. UUID generator keeps the previous list visible after an invalid count** (0 or 5000 shows the error and the old 5 UUIDs).
- **D17. JSON to CSV defaults**: "Protect against spreadsheet formulas" and "Add a BOM so Excel reads UTF-8" are both off by default; a cell `=SUM(1)` is written unprefixed and accented text may open garbled in Excel. Both are options, so this is a default-choice remark.
- **D18. Touch targets under 24 px at 360 px**: native file inputs are 257x20 px on 21 pages (e.g. `json-diff-patch`, `json-formatter`, `text-diff`, `word-counter`); some checkboxes/radios are also under 24 px. (The earlier report's target-size check excluded these native controls.)
- **D19. Several validation errors say "Your original files were not changed"** even when the user typed text (e.g. an invalid URL escape), which reads oddly.

## 6. What is solid (evidence-backed)

- All 67 pages: single h1, unique tool-specific title and description (one exception class: D4/D5 wording), mode line ("Local" or "Server" with retention text), breadcrumbs, 3 related links, no console errors, no failed or third-party requests, no horizontal scroll at 1280 px, no contrast failure in empty state in either theme.
- Output correctness for all 34 smoke-tested tools; PDF structure checks (order, page size, rotation), image pixel checks (crop), byte-identity of JPEG scan data after metadata removal, QR generate-then-read round trip, SHA-256 vector, GPS math, 142-bit entropy figure.
- The three backend tools work against real qpdf on the deployed server: AES-256 (`/V 5 /R 6`) output, unlock round trip, typed errors (`wrong_password` 422, `unsupported_format` 415, empty 400), no password in URL, wrong password clears the field and keeps the file.
- Resource handling: a 45 MB hash, a 40 MB merge, a 56 MB image and a catastrophic regex did not crash or freeze the tab; oversize JSON is refused with a clear message.
- Markdown sanitising (script, `javascript:`, event handlers, remote images) holds.
- Headers on HTML and API responses; MIME types of all JS, CSS and wasm assets; gzip; immutable caching of hashed assets; pre-rendered per-tool HTML.
- Keyboard order on `uuid-generator`: skip link, header, breadcrumbs, favourite, tool controls, related links; focus outline visible (2.67 px solid) on every stop.

## 7. Not verified

- Firefox, Safari, mobile browsers, real touch devices; only emulated 360 px and 1280 px in one Chromium build. Physical drag-and-drop with a mouse.
- Screen readers (NVDA, VoiceOver, TalkBack), axe-core scan, reduced motion, zoom to 200 percent, high-contrast mode. Contrast was computed only for the empty state, not for result panels.
- True offline behaviour (browser offline mode was not available; D11 is inferred from requests). Behaviour on slow or metered networks.
- The 33 tools listed at the end of section 3 were not functionally tested; spreadsheet tools, `pdf-extract-text`, `pdf-metadata`, `pdf-page-numbers`, `pdf-watermark`, `crop-pdf` and `watermark-image` in particular.
- Server limits: 50 MB uploads, 1000 pages, rate limiting (429), the Unlock lockout, concurrency, Nginx body-size limits, abandoned-job cleanup after 30 minutes. Only tiny files and a handful of requests were sent on purpose.
- `optimize-pdf` through the UI; its compression benefit on real documents.
- Encrypted-file messages in other tools pointing to Unlock PDF; `unsupported_encryption` handling.
- Files from real cameras and real-world PDFs (scanned, linearised, form PDFs, rotated pages); EXIF orientation behaviour; HEIC; animated GIF.
- Another agent was using the same browser pane during this sweep (my first tab was navigated to a local preview mid-run); results above came from scripts re-run on my own tab, but the pane's shared state means timings may include contention.
- Long-session behaviour (memory growth after many files), and what happens on a physical device with low memory for the 56 MB image.

## 8. Reviewer artefacts

Scratch scripts and generated fixtures: `C:\Users\chana\AppData\Local\Temp\claude\s\330699151563\scratchpad\` (`tools.json`, `idx.js`, `srv\*.pdf`, `fx\*`). Not part of the repo.
