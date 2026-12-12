# Phase 6 test report (Reviewer/Tester) - round 1

Date: 2026-12-12. Environment: Windows 11 ARM64, Chromium (Playwright desktop + Pixel 7 emulation). Application code was
not modified by the reviewer. New test files: `frontend/e2e/review-a11y.spec.ts`, `frontend/e2e/review-regressions.spec.ts`.

## Gate results (measured)
Baseline (before UX/engineer changes, committed tree):
- backend ruff check clean; ruff format --check 34 files clean; mypy 34 files no issues; `export_tools --check` in sync.
- pytest: **96 passed** (PROJECT_STATUS.md claims 87 - stale number, S3 doc defect).
- frontend tsc -b clean; prettier --check clean; npm audit --omit=dev 0 vulnerabilities; check-licenses OK;
  vitest 845 passed (30 files); build OK; playwright 293 passed, 1 skipped (294).

After UX/engineer changes (rebuilt dist, working tree dirty):
- eslint: **1 error**, `src/tools/dev/UnitConverter.tsx:8:60` no-non-null-assertion (engineer, in-progress file).
- vitest x3: run 1 and 2 failed `src/lib/dev/calc.test.ts > percentages against Python Fraction > 400 random cases`
  (864/865); run 3 passed 865/865. The calc test is intermittent/in-flux (new engineer file): classify as product-or-test
  flake, needs the engineer to look (random cases + a Python oracle; check seed determinism). App.test.tsx passed in all 3 runs.
- playwright (rebuilt dist, desktop+mobile): 299 passed, 6 skipped, 1 failed, and that failure was my own test (false
  positive, see below); fixed in the test, re-run passed.
- Backend was not restarted; registry changed in the tree (not re-verified: pytest/mypy/ruff after the backend edits).

## Defects
### S1 (wrong output)
**D1. CSV parser drops a record whose only field is a quoted empty string.** `frontend/src/lib/dev/csv.ts` `endRow()`
(`if (!(row.length === 1 && row[0] === ''))`) cannot tell a blank line from `""`.
Repro: tool CSV to JSON, input `a` / `""` / `x` / `""` (one per line). Expected 3 records (Python `csv.reader` gives
`[''] ['x'] ['']`); actual 1 record. Fuzz: 1500 random inputs vs Python csv, 43 mismatches, all this cause. Also affects
`lib/data/convert.ts` and `jobs.ts`, which import `parseCsv` (CSV to Excel, spreadsheet tools), so single-column files
with empty values silently lose rows. Fix: track "field was quoted" and keep the row. Owner: engineer.
Regression test (fails now): `e2e/review-regressions.spec.ts` REVIEW-D1.

### S2
None confirmed.

### S3
- D2. CSV to JSON with "Detect numbers" on: `-0` becomes `0`, `1.0` and `1.50` become `1` and `1.5`, and decimals with more
  than 17 significant digits (`12345678901234567890.5` gives `12345678901234567000`, `0.30000000000000004123` loses
  digits) silently lose digits. The on-page note promises "no digits are lost" only for integers; the decimal case is
  not warned. `lib/dev/csv.ts` `inferValue`. Engineer: keep such values as text or warn.
- D3. URL encode "form" mode leaves `! ' ( ) ~` unescaped (JS `encodeURIComponent`); WHATWG form encoding escapes them
  (and the component mode differs from Python `quote` for `!'()*`). `lib/dev/codec.ts:84-92`. Engineer: document or
  adjust. (Not verified against a browser form submission.)
- D4. JSON to CSV with formula protection ON prefixes real negative numbers (`-5` gives `'-5`). Opt-in only; consider
  excluding numeric cells. `lib/dev/csv.ts`.
- D5. `docs/PROJECT_STATUS.md` pytest count (87) is stale; real count 96.
- D6. eslint error in `UnitConverter.tsx` (see gates).

## Verified OK (with evidence)
- Base64 encode/round trip vs Python base64 on 9 inputs incl. emoji ZWJ, NUL, 100 kB: all equal. URL component encode
  equals Python `quote(safe="-_.~")` on tested inputs except the `!'()*` characters (D3).
- Reflow: no horizontal scroll at 320 px and at 640 px (200% zoom equivalent) on Home and all 47 tool pages.
- Contrast: every text node on Home and all tool pages, light and dark, >= WCAG AA (computed via canvas colour
  conversion so oklch is handled; ignores text with alpha < 1).
- Focus: every Tab stop on every page has a visible indicator (own outline/shadow, or card-level change for the
  stretched-link cards on Home; checked with the new UX build, also by keyboard in the browser pane).
- Touch targets >= 24x24 CSS px on mobile for all buttons/links/inputs (skip link excluded as sr-only).
- UX regression (rebuilt dist): existing `site.spec.ts` selectors, 360 px layout, keyboard path and shortcuts pass.

## Not done / not verified
- PDF adversarial fixtures were generated (reportlab/pypdf: mixed sizes, pre-existing /Rotate, CropBox offset,
  non-zero MediaBox origin, inherited attributes, junk prefix, compressed xref, truncated, empty, RC4 empty-password) in
  the scratchpad but NOT yet driven through the tools; pypdf-based verification of merge/split/rotate/page-numbers on
  them is still open. Same for image, xlsx and backend optimize adversarial inputs, offline mode, back/forward, cancel.
- Firefox, Safari, screen reader, real devices: unavailable/not run. Nginx CSP build, Docker: not run.

# Round 2 (continuation)

## Final gates (after engineer + UX changes; 58 tools registered; backend restarted by the reviewer on :8000)
- backend: ruff check clean; ruff format --check 39 files clean; mypy 39 files no issues; export_tools --check in sync;
  pytest **106 passed**.
- frontend: tsc -b clean; eslint clean (the UnitConverter error is gone); vitest **957 passed x3 runs** (the calc.test flake
  did not recur); npm audit --omit=dev 0 vulnerabilities; check-licenses OK (35 production packages); build OK.
- prettier --check: **1 file fails**, `frontend/scripts/generate-licence-texts.mjs` (engineer, new file). Product/hygiene, S3.
- playwright (desktop+mobile, full suite incl. new Phase 6 specs): 343 passed, 14 skipped, 3 failed on the first run
  (`dev-phase6 JSON path query`, `site tool page structure json-diff-patch` overflow 16 px, `site ... markdown-preview`
  strict-mode h1). All three passed on 3 consecutive re-runs; classified environmental/flaky: the engineer rebuilt `dist`
  while the suite ran (new tools missing/half-built). Not reproduced; not a confirmed defect. Note for the engineer:
  Markdown preview renders user `# Hello` as an `<h1>` inside the page (a second h1 on the tool page); worth demoting
  rendered headings (a11y heading structure, S3).
- REVIEW-D1 (CSV `""` rows): **fixed**, regression test now passes.

## Adversarial inputs driven through the real UI and verified independently
PDF (pypdf as oracle; fixtures: mixed A4/landscape with /Rotate 90, CropBox offset, non-zero MediaBox origin, outlines;
inherited /Rotate on the Pages node; junk prefix; xref/object streams; 300 pages; truncated; empty; RC4 empty-password):
- rotate: every page rotation = original + 90 (inherited 90 became 180; MediaBox/CropBox and outlines unchanged). OK.
- delete, reorder (reverse, 300 pages), split ("2,1" gives two files in the requested order), page numbers, text extraction:
  page counts, order, sizes, inherited rotation and text all correct. OK.
- merge of 5 PDFs (14 pages): order, sizes and rotations correct, inherited rotation materialised per page. OK.
- bad files: empty, truncated and encrypted are refused with clear messages in the browser tools; the encrypted file is
  refused even though its user password is empty (documented policy: encrypted PDFs unsupported).
- optimize-pdf (live backend, raw body POST `/api/v1/tools/optimize-pdf`): mixed/inherit/compressed/links come back with
  identical boxes, rotation and text per page (pypdf); truncated gives 422 "may be damaged"; empty 400; encrypted 422;
  rate limiter answers 429 `rate_limited` after a burst of 8 requests (works as designed).
  S3: a valid PDF with junk bytes before `%PDF-` is accepted by the browser tools but rejected by the server with 415
  "File content does not match its type" (inconsistent; the server is the stricter one, acceptable but undocumented).
Images (decoded with Pillow): EXIF-orientation-6 JPEG converted/resized keeps the visible orientation (pixels rotated,
tag dropped, red/blue sides correct); transparent PNG to JPEG gets a white background; 16-bit grey and CMYK JPEG convert
with correct extremes; animated GIF uses the first frame (documented in the UI); 60000x60000 PNG header is refused
instantly ("over the 100 megapixel limit"); corrupt, fake and zero-byte files get clear errors; metadata removal drops
the camera make and keeps only the orientation tag. S3: remove-image-metadata on a **truncated JPEG** reports
"No metadata found; file unchanged" and offers the damaged file as a normal result (the tool does not re-encode, so it
cannot notice damage).
Spreadsheets: xlsx-to-csv on an openpyxl file with dates, datetimes, merged cells, formulas (no cached values), 2**53+1,
1e21, emoji and quoted newlines gave correct CSV (formulas without cached values are blank, documented); a 300 MB
decompression bomb (311 KB zip) is refused in 2.6 s ("expands to more than 200 MB"); BOM CSV to XLSX keeps `007` and
`00123` as text (openpyxl re-read). Minor S3: `-0` is written as `-0`; integers above 2^53 lose their last digits
(inherent to doubles, not warned in the CSV).
Navigation: back/forward/reload on a tool page and 5 repeated runs of a tool are stable; a loaded tool keeps working
offline, and client-side navigation to a not-yet-loaded tool while offline did not crash the page (no error boundary
text), though no offline message was verified.

## Defect totals
S1: 1 found, 1 fixed (CSV `""` rows). S2: 0. S3 open: remove-image-metadata on truncated JPEG; junk-prefix PDF
inconsistency; Markdown preview h1; prettier on generate-licence-texts.mjs; xlsx big-integer digits; docs count drift.

## Reviewer files
`frontend/e2e/review-a11y.spec.ts`, `review-regressions.spec.ts`, `review-nav.spec.ts` (run in the suite);
`review-pdf-drive.spec.ts`, `review-img-drive.spec.ts`, `review-xl-drive.spec.ts` are exploration drivers that skip unless
REVIEW_FX/REVIEW_IMG/REVIEW_XL env vars point to fixture directories (fixtures are not committed).
Not verified: Firefox, Safari, screen readers, Nginx CSP build, Docker, real scanned/real-world corpora, cancel buttons on
long jobs.
