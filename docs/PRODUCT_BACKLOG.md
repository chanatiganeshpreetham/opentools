# OpenTools — Product Backlog (Phase 5 and beyond)

Owner role: Product Owner. Audience: Builder agent and maintainer. Written 2026-12-11 against the repo state
"Phases 0-4 built" (8 PDF, 5 image, 8 developer tools). This file is a plan, not a status report: nothing in it is
built. Rules in `CLAUDE.md` and `OPENTOOLS_MASTER_PROMPT.md` still win on any conflict.

Licence facts below were read from the npm and PyPI registries on 2026-12-11 (`license` field, direct `dependencies`,
and the licence of every listed transitive package). That is metadata, not a legal review. The Builder must still run
`npm run licenses` and read the actual LICENSE file of each package at install time (the gate in `docs/DEPENDENCIES.md`).

---------------------------------------------------------------------------------------------------------------------

## 1. Product principles and quality bar

1. **Accuracy beats breadth.** A tool ships only if its output can be checked against an independent oracle (a second
   library, a hand-computed fixture, a round trip, or a spec test vector). "It returned 200" or "it looks right" is not
   verification. Tools we cannot verify are deferred, not shipped with a disclaimer.
2. **Every converter states its limits on the tool page**, in plain words, before the user runs it (what is lost:
   formulas, styles, bookmarks, images; what is unsupported: `.xls`, encrypted files; size caps). The limit text lives
   in the registry entry (`limits.notes`) and in `docs/TOOLS_*.md`; both are updated in the same change.
3. **Browser-first, server only when justified.** Default is browser. A backend tool needs a written reason in the
   backlog item (CPU, native library, memory). The processing-mode badge is always visible.
4. **No invented numbers.** No compression ratios, accuracy percentages or speed claims unless measured on a committed
   corpus and recorded in the docs with the command that produced them.
5. **Data safety:** never silently drop or alter data. If a conversion cannot represent something, it either refuses with
   a specific message or reports "N cells/rows changed or skipped" in the result summary.
6. **Untrusted input everywhere.** Spreadsheets, XML, YAML, Markdown and SVG are attack surfaces (zip bombs, entity
   expansion, prototype pollution, XSS). Each such tool has explicit size/entry/depth caps and a hostile-input test.
7. **Accessibility baseline (WCAG 2.1 AA target):** keyboard-operable everything, visible focus (exists), labelled
   controls, `aria-live` for results/errors, colour is never the only signal, contrast >= 4.5:1 in both themes,
   touch targets >= 44px on mobile, `prefers-reduced-motion` respected. Verified with `@axe-core/playwright`
   (see section 4, dev-only) plus a manual keyboard pass per tool.
8. **Privacy statements must be true.** The privacy text is generated from the registry processing mode, never
   hand-written per page. No analytics, no third-party requests, no CDN fonts. A Playwright test fails the build if
   any page makes a network request to a different origin.
9. **Restrained utility design.** Plain, dense, readable. No gradients, hero illustrations, "AI" badges, fake stats,
   animated counters or marketing language. One accent colour. System font stack unless a licensed font is needed
   inside a generated PDF.
10. **Small increments.** Each increment in section 6 is shippable alone, with its own tests and doc update.

### Quality bar per tool (adds to CLAUDE.md section 13)
- At least one **independent oracle test** (named in the item below).
- At least one hostile/malformed input test; one Unicode/odd-filename test; one empty-input test; one boundary test.
- Vitest for the pure logic in `src/lib/<area>/`, Playwright for the UI path on desktop Chrome and Pixel 7 including
  decoding the downloaded output (as existing e2e specs do).
- Registry entry with limits, accurate privacy text and `docs_ref`; `docs/TOOLS_<AREA>.md` section with
  "Known limitations".
- No new `eslint-disable`/`@ts-ignore`; strict TS stays on.

---------------------------------------------------------------------------------------------------------------------

## 2. UX/UI improvement plan for the existing site

Findings from reading the current code: `Home.tsx` shows one flat grid with a search box; `ToolPage.tsx` fetches the whole
tool list from the backend on every visit (a browser-only tool cannot render if the API is down), has no per-page
title/meta, and uses a hand-written section order; `Layout.tsx` has only "Tools" and "Privacy"; `Privacy.tsx` is three
sentences and not derived from data; `index.html` has a single static title. Each item below is small and testable.
IDs are `UX-n`; do them in the order listed (see section 6 for how they fit the increments).

| ID | Change | Test / acceptance |
|----|--------|-------------------|
| UX-1 | **Static tool catalogue.** Add a build step that exports the registry to `frontend/src/generated/tools.json` (extend `backend/scripts/export_openapi.py` or add `export_tools.py`; CI drift check like OpenAPI). Home and ToolPage read this file, not `GET /api/v1/tools`. Browser tools work with the backend stopped. The API endpoint stays for self-hosters. | Vitest: JSON matches registry (CI drift script exits non-zero when stale). Playwright: stop backend, Merge PDF page still loads and runs. |
| UX-2 | **Home grouped by category** with section headings in fixed order (PDF, Images, Spreadsheets and data, Text and developer, Business documents), each with count. Planned tools are collapsed under "Coming later" and are not links (no dead ends). | Playwright: headings exist; planned tool is not a link; no empty category rendered. |
| UX-3 | **Filter chips + search**: chips = All, PDF, Images, Data, Developer, Business, plus a "Runs in your browser" toggle. Search matches name, description, id and a new `keywords` registry field (so "excel" finds "XLSX to CSV", "jpg" finds converters). Query and chip state live in the URL (`?q=&cat=`) so back/forward and sharing work. `/` focuses the search box (unless typing in a field). Result count announced via `aria-live="polite"`. Empty state: "No tools match 'x'. Clear search" with a button. | Vitest on `filterTools` incl. keyword and diacritics-insensitive match; Playwright: type "excel", expect data tools; press `/`; reload keeps filter. |
| UX-4 | **Consistent tool page layout** via one `ToolShell` component: breadcrumb (All tools / Category), H1, one-sentence description, mode badge **with a one-line explanation** ("Your files stay on this device"), the tool area, then below it: "How it works" (2-4 lines), "Limits" (from registry), "Privacy" (generated), "Related tools" (same category, 3 links). Existing tools are migrated by wrapping, not rewriting. | Playwright axe check on every tool route; test asserts each route has exactly one `h1`, one mode badge, a Limits and Privacy section. |
| UX-5 | **Shared file drop zone** (`FileDrop`): drag-and-drop plus a real `<input type=file>` behind a visible button; announces "N files added"; shows name, size and a remove button per file; rejects wrong types with an inline reason naming the accepted formats; the whole zone is keyboard operable (Enter/Space). Replace ad-hoc inputs in `tools/shared.tsx` incrementally. | Playwright: upload via picker and via drag event; wrong type shows message; keyboard-only upload; remove file works. |
| UX-6 | **Result panel + "Process another file".** After success: summary line ("3 pages, 412 kB, 120 ms" only when measured), Download button, "Start over" (clears inputs and focuses the drop zone). After failure: plain-language reason, what to try, no stack text. Work-in-progress shows an indeterminate spinner and a Cancel button only where the library truly supports cancel (pdf.js yes). No fake percentages. | Playwright per tool family: success shows Download and Start over; start over resets and focus lands in drop zone. |
| UX-7 | **Dark mode.** Tailwind v4 `dark:` variant driven by `prefers-color-scheme` with a three-state toggle in the header (System / Light / Dark) persisted in `localStorage` key `opentools.theme`. Apply the class before first paint (inline script in `index.html`) to avoid a flash. Re-check focus ring and badge contrast in dark. | Playwright with `colorScheme: 'dark'`; axe contrast check on Home and two tool pages in both themes. |
| UX-8 | **Recent and favourite tools, localStorage only.** Star button on tool cards and tool page; Home shows "Favourites" and "Recently used" rows (max 6) above the categories when non-empty. Keys `opentools.favorites`, `opentools.recent` store tool ids only (never file names or contents); tolerate corrupt/unknown values; a "Clear saved tool history" button on the Privacy page. State this in the privacy text. | Vitest on the storage module (corrupt JSON, unknown ids pruned, cap 6); Playwright: star, reload, appears; clear removes. |
| UX-9 | **Keyboard shortcuts**, documented in a "Keyboard shortcuts" dialog opened with `?`: `/` focus search; `g h` home; `Ctrl/Cmd+Enter` run the current tool where it has a primary action; `Esc` closes dialog/cancels. Never bind a bare key while focus is in an input/textarea/contenteditable. Shortcuts must not be the only way to do anything. | Vitest on the key-handler guard; Playwright: `?` opens dialog, `Esc` closes and returns focus. |
| UX-10 | **Responsive/mobile pass.** No horizontal scroll at 360px on any route (Playwright asserts `scrollWidth <= innerWidth`); header menu closes on route change (exists) and on Escape; tables (CSV preview, diff) scroll inside their own container with a visible scroll hint; primary buttons full-width on mobile. | Playwright at Pixel 7 and a 360px viewport for every tool route. |
| UX-11 | **SEO and metadata.** A tiny `useDocumentMeta` hook sets `document.title` ("Merge PDF online - free, private | OpenTools") and `<meta name=description>` from registry text on each route; `index.html` gets Open Graph basics and a canonical placeholder. Because the app is a client-rendered SPA, add a build-time step that emits a static `sitemap.xml`, `robots.txt` and per-tool `index.html` stubs with correct `<title>`/description (prerender of head only, no SSR framework). Descriptions are written to be accurate ("Combine PDFs in your browser. Nothing is uploaded.") and are unique per tool. | Vitest: every tool has unique title <= 60 chars and description <= 160 chars; build test: `dist/tools/merge-pdf/index.html` contains the title. |
| UX-12 | **Privacy page rewrite, generated from data.** Sections: what runs locally (list of tools, from registry), what runs on the server (list, with retention default 30 minutes and that the self-hoster controls it), what is stored in your browser (theme, favourites, recent: ids only), what is never collected (no accounts, no analytics, no third-party requests, no document contents in logs), and a "last verified" line tied to a test, not a date typed by hand. Do not claim hosting is free or that browser mode is "more secure". | Vitest: page lists exactly the tools whose mode is backend/hybrid under "Server"; Playwright "no cross-origin requests" test across Home, 3 tool pages, Privacy. |
| UX-13 | **Error and empty states** for: API down (only matters for server tools: tool page shows "This tool needs the server, which is not reachable. Try again or self-host."); unknown route (404 page with search box); JS disabled (`<noscript>` message); unsupported browser feature (e.g. no `OffscreenCanvas`/WebCrypto: message naming the feature). Add a top-level React error boundary with a "Reload" button and no stack text. | Vitest/Playwright for each state (route interception to simulate API down). |
| UX-14 | **Header/footer.** Header gains the theme toggle, a visible search link; footer gets Privacy, Source (GitHub link once the repo is public), Licence (MIT) and Third-party notices pages. Mobile menu uses a real list and traps nothing (no focus trap needed since it is not modal). | Playwright keyboard tab order test on the header. |
| UX-15 | **Large-input responsiveness.** Move the heavy loops (pdf-lib page copy for >50 pages, XLSX parse, image batch) into Web Workers behind a small `runInWorker` helper with cancel; show real progress only when the worker reports counts. Do this per tool when touching it, and always for the new spreadsheet tools. | Playwright: a generated 500-page PDF merge keeps the page responsive (a `requestAnimationFrame` heartbeat does not stall > 200 ms); Cancel works. |

Design constraints for all of the above: system font stack, one accent (the existing blue focus colour), slate neutrals,
borders rather than shadows, 8px spacing scale, max content width stays 5xl, no icon library (inline SVG for the few
icons: star, sun/moon, x). No new dependency is needed for section 2 except dev-only `@axe-core/playwright`.

---------------------------------------------------------------------------------------------------------------------

## 3. Prioritised feature backlog

Legend: **P0** = ship first (high demand, verifiable, library approved). **P1** = next. **P2** = later or conditional.
Mode is `browser` unless stated. "Oracle" = how correctness is checked objectively. "Lib" = from section 4.
All new tools must also be added to the registry with `keywords`, `limits.notes`, `docs_ref`.

### 3.1 PDF (docs/TOOLS_PDF.md)

**PDF-1 `pdf-extract-text` (P0)**
- Story: As a user I paste/export the text of a text-based PDF as .txt (per page separators, optional "keep line breaks").
- Mode: browser (pdfjs-dist `getTextContent`, already installed).
- Accuracy risk: reading order in multi-column layouts, ligatures, hyphenation, RTL, scanned PDFs yield nothing.
- Verification: generate fixtures with pdf-lib containing known strings at known positions (single column, two columns,
  Unicode via embedded Noto Sans, rotated page); compare extracted text to the known source after whitespace
  normalisation; cross-check against `pypdf` `extract_text` run by a backend test on the same fixtures (word-set
  equality, not exact string). Scanned fixture (image-only page) must produce an explicit "No selectable text found;
  this looks like a scan (OCR is not available)" result, never an empty success.
- Acceptance: per-page markers; empty-text and encrypted PDFs give specific messages; limit 100 MB / 2000 pages as
  other PDF tools; documented that column order is best-effort. Lib: pdfjs-dist (existing).

**PDF-2 `pdf-page-numbers` (P0)**
- Story: Add "Page 3 of 12" style numbers at a chosen position/format, start number, skip first page.
- Mode: browser (@cantoo/pdf-lib `drawText`, standard Helvetica).
- Risk: rotated pages (number appears sideways), non-zero MediaBox origin, CropBox, existing content overlap.
- Verification: for pages with /Rotate 0/90/180/270 and an offset MediaBox, extract text with pdf.js and assert the number
  string exists on each page; render page with pdf.js and assert the dark pixels of the number lie inside the expected
  corner region in *visual* orientation. Count numbered pages == expected.
- Acceptance: formats `N`, `Page N`, `N / total`, positions 6 (top/bottom x left/centre/right), margin input, first
  page skip, range; original page count/order/size unchanged; text colour/size options limited to safe defaults.

**PDF-3 `pdf-watermark` (P1)**
- Story: Stamp diagonal or centred text (e.g. DRAFT) with opacity on all or selected pages. Text only in the first
  release (image watermark P2).
- Risk: rotation maths per page rotation, Unicode text not in WinAnsi.
- Verification: same pixel-region + text-extraction oracle as PDF-2; non-WinAnsi input gives a clear error until Noto
  Sans embedding (section 4, fonts) lands.
- Acceptance: opacity 5-100 %, angle presets 0/45/-45, selected pages via the existing page-spec parser.

**PDF-4 `pdf-metadata` (P1)**
- Story: View and edit Title/Author/Subject/Keywords, or strip all metadata (privacy).
- Mode: browser. Risk: XMP packet and Info dict can disagree; stripping only Info leaves XMP; PDF producer strings.
- Verification: after "strip", re-parse with pypdf (test script) and assert `/Info` empty and no `/Metadata` stream in
  the catalog; assert page content unchanged (page count + extracted text equal).
- Acceptance: tool shows what was found before the user acts; the doc says exactly which fields are cleared.

**PDF-5 `protect-pdf` and PDF-6 `unlock-pdf` (P1)**
- Story: Password-protect a PDF with AES-256; remove the password from a PDF **when the user supplies the correct
  password**. No password cracking, ever.
- Mode: browser via `@cantoo/pdf-lib` `encrypt()`/decrypt (MIT, supports AES-256 R6; verified in its README).
- Risk: compatibility with readers, owner vs user password semantics, losing permissions; false sense of security.
- Verification: round trip (encrypt then decrypt, page count and extracted text equal); independent open with
  `pypdf`+`cryptography` in a **dev-only** backend test fixture script (do not add `cryptography` to runtime);
  wrong password must fail with a specific error; pdf.js must prompt/refuse without password.
- Licence: no new dependency. Note this reverses the current "encrypted PDFs rejected" stance only inside these two
  tools; other tools keep rejecting, with a message pointing to Unlock PDF.
- Acceptance: user is told the password is never stored or sent; losing it means the data is unrecoverable.

**PDF-7 `compress-pdf` (P2, conditional)**
- Not "image recompression" until we can do it without destroying text. Option: for PDFs whose bulk is JPEG images,
  re-encode embedded images at user-selected quality using pdf-lib object access. Needs a measured corpus and a risk
  review. Until then `optimize-pdf` remains the honest, lossless option. Do **not** ship a "rasterise every page"
  compressor under the name compress (it destroys selectable text and inflates many files).

**PDF-8 `pdf-info` / page thumbnails organiser (P2).** Visual drag-and-drop page organiser using pdf.js thumbnails
replacing the typed page-spec for reorder/delete. UX improvement, not new capability; do after UX-5/UX-6.

**Deferred/Rejected PDF:** PDF to Word/Excel/PowerPoint (no open library does this accurately offline; wrong output
would be worse than none), PDF to HTML, edit existing text, redaction (a visual box over text that remains extractable
is a data leak; true redaction requires content-stream rewriting we cannot verify), digital signatures (PKI/legal
claims), PDF/A conversion, OCR (section 5), form filling (P2 later: AcroForm field list/fill via pdf-lib is feasible
but behaviour across viewers is risky; revisit after Phase 5).

### 3.2 Spreadsheets and data (new `docs/TOOLS_DATA.md`)

Shared design: one `lib/data/table.ts` model `{ headers: string[], rows: string[][] }` plus a `Workbook` type
`{ sheets: {name, rows: Cell[][]}[] }` where `Cell = string | number | boolean | Date | null`. Reuse the existing
tested `lib/dev/csv.ts` for CSV (do not add papaparse; see section 4). All spreadsheet parsing runs in a Web Worker
(UX-15). Caps: 25 MB file, 200 000 rows x 100 columns per sheet, 20 sheets; zip-entry count and uncompressed size
guard before parsing (XLSX is a ZIP: reject > 200 MB expanded or > 2000 entries, compression ratio > 100).
Shared honesty text: ".xlsx and .csv only. `.xls`, `.xlsm` macros, pivot tables, charts, images, conditional formatting
and cell styles are not preserved. Formulas are converted to their last saved values."

**DATA-1 `xlsx-to-csv` (P0)**
- Story: Pick a sheet (or all sheets as separate CSV in a ZIP); choose delimiter (comma/semicolon/tab) and encoding
  (UTF-8 with or without BOM; BOM default for Excel friendliness).
- Risk: dates (Excel serials, 1900 vs 1904 system, the 1900 leap-year bug), number formatting (leading zeros, long
  numbers > 15 digits, percentages), formulas without cached values, merged cells, hidden sheets, shared strings.
- Verification: fixture XLSX files created by an **independent writer** (openpyxl in a dev-only fixture script that
  commits the generated `.xlsx` and a hand-written expected `.csv`): strings with commas/quotes/newlines/Unicode, dates in
  both date systems, ints/floats (`0.1+0.2`), leading-zero text `007`, 16+ digit text, empty rows, a formula with cached
  value, merged cell, hidden sheet. Output CSV compared byte-for-byte to the expected file. Date handling policy is
  documented: ISO `YYYY-MM-DD` (or with time) for date-formatted cells.
- Acceptance: multi-sheet to ZIP; sheet names sanitised for filenames; CSV injection note + optional "prefix cells that
  start with = + - @ with an apostrophe" checkbox (default off, documented); row/col caps with clear errors.
- Lib: read-excel-file (browser entry).

**DATA-2 `csv-to-xlsx` (P0)**
- Story: Convert one or more CSVs into sheets of one XLSX; auto-detect delimiter; choose "treat numbers as numbers"
  vs "keep everything as text".
- Risk: Excel mangling (leading zeros, IDs, dates), delimiter and encoding detection (UTF-8 BOM, Windows-1252), formula
  injection on open, number-detection locale.
- Verification: write with write-excel-file, re-read with an independent reader (openpyxl in test fixture check script
  run in CI backend job, plus read-excel-file in Vitest); assert cell types and values for the same adversarial fixture as
  DATA-1 plus `=SUM(A1)` text (must be stored as a **string**, not a formula).
- Acceptance: text-by-default for columns with leading zeros or > 15 digits; encoding choice shown with the detected
  default; sheet name <= 31 chars and no `[]:*?/\`; auto column widths optional.
- Lib: write-excel-file (browser entry); csv from existing `csv.ts`.

**DATA-3 `remove-duplicates` (P0)** (the roadmap's "Excel duplicate cleaner")
- Story: Choose key columns (or entire row), case-insensitive and trim options, keep first/last, and either remove
  duplicates or only highlight/flag them in a new column. Works on CSV and XLSX (chosen sheet). Shows a report: rows in,
  rows kept, rows removed, and a downloadable "removed rows" file.
- Risk: what counts as equal (trim, case, Unicode normalisation NFC, `1` vs `1.0`, empty vs whitespace), stable order.
- Verification: property test (fast-check is **not** needed; seeded random generator in Vitest): for random tables,
  output rows are an order-preserving subsequence of input, no two kept rows share a key, every removed row has an
  earlier (or later for keep-last) kept row with the same key, `kept + removed == input`. Hand fixtures for NFC/NFD,
  case, whitespace, numeric text. Compare against a pandas `drop_duplicates` result computed once by a dev-only script
  and committed as expected CSV.
- Acceptance: normalisation rules listed in the UI before running; nothing modified except row removal; header row
  option; output keeps column order and original cell text.

**DATA-4 `merge-spreadsheets` and `split-spreadsheet` (P1)**
- Story: Merge files/sheets by appending rows (matching columns by header name or position, with a mismatch report);
  split a sheet into files by N rows or by a column's distinct values (ZIP).
- Verification: row-count conservation (`sum(parts) == whole`), header repeated per part, values byte-equal after
  round trip; column mismatch fixtures; filename collisions and illegal characters in split-by-value names.
- Acceptance: never guesses silently when headers differ - shows a mapping table and requires confirmation.

**DATA-5 `clean-spreadsheet` (P1)**
- Story: Trim whitespace, collapse spaces, remove empty rows/columns, change case, find/replace, normalise line endings,
  drop columns, rename headers, with a preview of the first 50 rows and a change count.
- Verification: each operation is a pure function with before/after fixtures, idempotence tests (applying twice equals
  once), and a "changed cells" count equal to a recount via diff of input and output.

**DATA-6 `sort-filter-spreadsheet` (P1)**
- Story: Sort by one or more columns (text, number, date, natural) and filter by simple conditions (contains, equals,
  greater than, empty) then export.
- Risk: sort stability, locale collation, mixed types, blanks last, numeric text.
- Verification: stable-sort property test; compare ordering with Python `sorted` using the same key on committed fixtures;
  document that text sort uses `Intl.Collator` with the chosen locale.

**DATA-7 `compare-spreadsheets` (P1)**
- Story: Compare two sheets by a key column; report added, removed, and changed rows (cell-level), export a report.
- Verification: constructed pairs with known additions/removals/changes (including duplicate keys, which must be
  reported as an error rather than guessed); apply the reported diff to file A and assert it equals file B.

**DATA-8 `json-to-xlsx` / `xlsx-to-json` (P2)** after DATA-1/2 prove the Workbook model. Reuses existing JSON<->CSV
flattening limits documented in `TOOLS_DEVELOPER.md`.

**DATA-9 `csv-viewer` (P2).** Read-only virtualised table preview with column stats (count, empty, distinct). Nice for
verifying other tools; needs a virtualised list (write ~80 lines ourselves; no dependency).

**Rejected/deferred data:** legacy `.xls` and `.ods` (parsers with unclear maintenance/licence or large attack
surface; revisit only with a vetted MIT/Apache library), formula recalculation or preservation (needs a spreadsheet
engine; we state "values only"), pivot tables, charts, Excel-to-PDF (layout fidelity cannot be verified offline),
macros, password-protected workbooks, Google Sheets integration (external service).

### 3.3 Text tools (new `docs/TOOLS_TEXT.md`, registry category `developer`; add category `text` only if the
maintainer agrees: default is to keep Home grouping "Text and developer" without a backend enum change)

**TXT-1 `text-case-converter` (P0).** UPPER, lower, Title, Sentence, camelCase, PascalCase, snake_case, kebab-case,
CONSTANT_CASE. Risk: Unicode (Turkish dotless i, German sharp s, combining marks), acronyms in camelCase.
Verification: fixture table of input/expected incl. `istanbul` under `tr` locale option, `straße` -> `STRASSE`,
Greek final sigma, emoji untouched; round trip identifier conversions on a word list. No library (JS built-ins +
`Intl.Segmenter` for word boundaries).

**TXT-2 `word-counter` (P0).** Characters (with/without spaces), words, sentences, paragraphs, lines, reading time
(documented formula: words / 200 wpm), UTF-8 bytes. Risk: what is a "character" (grapheme vs code unit), CJK words.
Verification: `Intl.Segmenter` grapheme counts on emoji ZWJ and combining-mark fixtures; word count compared with
`wc -w` on ASCII fixtures; document that CJK word counts use the segmenter and are approximate.

**TXT-3 `find-replace` (P0)** and **TXT-4 `regex-tester` (P0).** Plain/regex, case, whole word, preview with
highlighted matches, replace-all with `$1` groups, flags, match list with indexes and groups. Risk: catastrophic
backtracking freezes the tab, JS regex dialect differs from PCRE/Python.
Verification: matches compared with `String.matchAll` on fixtures; run the regex in a **Web Worker with a time-out**
(terminate at 2 s) and test a known ReDoS pattern (`(a+)+$` on `aaaa...!`) returns "timed out" instead of hanging.
UI states "JavaScript (ECMAScript) regex syntax". Mode: browser.

**TXT-5 `line-tools` (P0).** Sort (alpha, numeric, natural, length, reverse, random with `crypto`), remove duplicates
(case/trim options), remove empty lines, trim, add prefix/suffix, number lines, join/split by delimiter.
Verification: stable ordering and idempotence properties; numeric sort vs `sort -n` on fixtures; Unicode collation
option explicit.

**TXT-6 `markdown-preview` (P1).** Live GFM preview, copy HTML, export .html (sanitised). Risk: XSS via raw HTML/links,
`javascript:` URLs. Verification: OWASP-style XSS payload list must render inert (assert DOM has no `script`,
`on*` attributes, `javascript:` hrefs); GFM spec examples subset (tables, task lists, strikethrough, autolink) compare
to expected HTML. Preview rendered via sanitised innerHTML in the page (DOMPurify) and exports as a static file.
Lib: marked + DOMPurify.

**TXT-7 `lorem-ipsum` (P2).** Paragraph/sentence/word counts, deterministic seed option. Verification: counts exact,
seeded output reproducible. No library (embed a public-domain word list; the classical Lorem Ipsum text is
public domain Cicero).

**TXT-8 `slug-and-text-cleanup` (P2):** slugify, strip HTML tags (via DOMParser, never innerHTML on live DOM), remove
accents, normalise whitespace. Accuracy: slug rules documented, tested with Unicode fixtures.

### 3.4 Developer tools additions (docs/TOOLS_DEVELOPER.md)

**DEV-1 `jwt-decoder` (P0).** Decode header/payload (base64url), show `exp/iat/nbf` as human time, flag expired.
**Does not claim a token is valid** unless the user supplies an HS256/384/512 secret or an RS/ES public key (P1) and
the signature check passes via Web Crypto. Warn "Do not paste production tokens into any website" is unnecessary as
nothing is sent, but still state "decoded locally".
Verification: RFC 7519 / jwt.io sample tokens with known claims; RFC 7515 appendix A test vectors for HS256/RS256/ES256
signature verification; tampered payload fails; `alg: none` is displayed as unsigned and never "valid".
Lib: none (Web Crypto, existing base64 code).

**DEV-2 `timestamp-converter` (P0).** Unix seconds/milliseconds <-> ISO 8601 <-> local/UTC and a chosen IANA zone;
"now" button; auto-detect s vs ms with explicit override. Risk: seconds/ms/microsecond ambiguity, DST, year 2038, negative
epochs, zone database in the browser. Verification: fixed table (0, 1700000000, -1, 2^31, 253402300799, leap-day,
DST transition instants in `America/New_York` and `Europe/London`) compared to Python `zoneinfo` output committed
as expected values. `Intl.DateTimeFormat` only; no library.

**DEV-3 `color-converter` (P0).** HEX/RGB/HSL/HWB/OKLCH, with contrast ratio (WCAG) readout and a native colour
picker. Risk: gamut clipping, rounding. Verification: CSS Color 4 spec worked examples and `culori` round trips within
stated tolerance; contrast computed per WCAG 2.x formula against the W3C worked examples (black/white = 21:1).
Lib: culori 4.0.2 (already in the dependency tree).

**DEV-4 `qr-generator` (P0)** and **DEV-5 `qr-reader` (P1).**
Generator: text/URL/Wi-Fi/vCard/email templates; error-correction level L/M/Q/H; size and quiet-zone; PNG and SVG
download. Risk: content too long for version 40, Unicode encoding (UTF-8 ECI), low-contrast colours unreadable.
Verification: **round trip** - every generated QR is decoded with the reader library over a matrix of
(content, EC level, size) incl. emoji and 2 000-char text, and must equal the input; contrast guard refuses colour
pairs below a 4:1 ratio. Reader: from image file or camera (camera only on explicit click, `getUserMedia`, nothing
stored); verify against committed QR images produced by an independent generator (python `qrcode` in a dev-only script)
and degraded versions (rotated 90/180, 50 % scale, JPEG q40). Lib: qrcode-generator, jsQR.

**DEV-6 `hmac-generator` (P1)** extends the existing Hash tool: HMAC-SHA-256/384/512, hex/base64 output, key as text
or hex. Verification: RFC 4231 test vectors. Web Crypto only. File hashing (P1): streamed chunk hashing of files up to
the size cap; SHA-1 labelled "not for security".

**DEV-7 `data-format-converter` (P0 for YAML, P1 for XML/TOML).** JSON <-> YAML, JSON <-> XML, JSON <-> TOML, YAML <-> TOML
via JSON as the pivot, with a visible "lossy conversions" list (YAML comments/anchors lost, XML attributes vs
elements convention shown, TOML has no null and no top-level arrays, dates/ints > 2^53, key order).
Verification: round trip tests where representable (A -> B -> A deep-equal); YAML 1.2 core-schema test cases
(`no`, `on`, `0o14`, `1e3`, `~`, anchors) with expected parse results documented; TOML official `toml-test` valid
cases subset committed; XML with attributes/mixed content/CDATA/entities fixtures; hostile inputs: billion-laughs
entity expansion, deep nesting (cap 100), `__proto__` keys (existing bug class from Phase 4: must stay data).
Libs: yaml (ISC), fast-xml-parser (MIT), smol-toml (BSD-3). Parsers run with limits; no `eval`-style YAML tags
(use the core schema, no custom tags).

**DEV-8 `markdown-...`** is TXT-6. **DEV-9 `number-base-converter` (P1).** Bin/oct/dec/hex/arbitrary base 2-36 using
`BigInt`, two's-complement view for 8/16/32/64-bit, and signed/unsigned. Verification: table of known values incl.
`2^64-1`, negatives, invalid digits rejected, leading zeros; compare to Python `int(x, base)` expected CSV.

**DEV-10 `cron-explainer` (P1).** Explain a 5-field (and optional 6-field/Quartz-like if the library supports it)
cron expression in English, show the next 10 run times in a chosen IANA zone. Risk: dialect differences (Vixie vs
Quartz, day-of-month AND/OR day-of-week OR semantics, `L`, `W`, `#`), DST. Verification: explanation
fixtures vs expected strings; next-run times compared with Python `croniter` output generated once and committed (both
OR semantics for dom/dow); UI names the dialect. Libs: cronstrue (explain), cron-parser (next runs).

**DEV-11 `diff-checker` improvements (P1).** Existing `diff.ts` is line-based. Add word-level highlight inside changed lines,
side-by-side and inline views, ignore whitespace/case options, unified-diff download. Verification: for random
string pairs, applying the produced edit script to A yields B (property test); compare line diff size with `diff`
(jsdiff 9.0.0, BSD-3) in a dev test only (no new runtime dependency); minimal-edit check on known cases.

**DEV-12 `password-generator` (P1).** `crypto.getRandomValues` with rejection sampling (no modulo bias), length,
character classes, exclude ambiguous, passphrase from an embedded word list **only if** a word list with a clear
licence is added (EFF long list is CC BY 3.0 - attribution required; defer passphrase). Verification: statistical
uniformity chi-square on 1e5 draws within tolerance; every selected class appears when requested.

**DEV-13 `url-parser` (P2)** (query params table, edit and rebuild; uses `URL`). **DEV-14 `html-entities` (P2).**
**DEV-15 `json-schema-validator` (P2):** Ajv 8.20 (MIT) - the compile step uses `new Function`, which conflicts
with the planned strict CSP (no `unsafe-eval`); would require the standalone/pre-compiled mode, so P2 and blocked
until evaluated. **DEV-16 `jsonpath-query` (P2)**.

**Rejected developer:** SQL formatter (dialect-dependent, cannot be verified generally), JS/CSS minifiers and
beautifiers (correctness depends on full parsers; heavy), HTML formatter, MD5 (kept out deliberately), "AI" code
tools, regex generation from examples, curl-to-code converters, user-supplied script execution, any tool that fetches
URLs on the server (SSRF) such as header inspectors or link checkers, IP/WHOIS/DNS lookups (external services).

### 3.5 Image additions (docs/TOOLS_IMAGES.md)

**IMG-1 `rotate-flip-image` (P1).** Rotate 90/180/270 and flip with EXIF-orientation-aware handling. Verification:
decoded pixel sampling of corners on an asymmetric fixture (existing technique in image e2e).
**IMG-2 `exif-viewer` (P1).** Show camera, date, GPS (coordinates as text only; no map tiles, since a map would call a
third party), orientation. Lib: exifr 7.1.3 (MIT, zero dependencies; last published 2022 - treat as stable but unmaintained;
alternative is a ~150-line own TIFF/EXIF reader, which the Builder may choose instead). Verification: fixtures with known
tags generated by a dev script (Pillow/piexif in an out-of-repo script, outputs committed) and compare field by field;
confirm that after Remove Metadata the viewer shows none.
**IMG-3 `image-to-base64` / data URI (P2).** **IMG-4 `favicon-generator` (P2):** PNG sizes plus a hand-built ICO
(ICO is a simple container; verify by decoding headers). **IMG-5 `svg-to-png` (P2):** render via `<img>` of a Blob URL
only (scripts never run in image context), size caps; no DOM injection of the SVG.
**IMG-6 `image-to-text-qr` ->** covered by DEV-5. Rejected: background removal and upscaling (ML models, weights
licences, accuracy cannot be asserted), HEIC/HEIF (libheif is LGPL and patent-encumbered codecs; revisit only after
explicit maintainer decision), RAW formats, GIF/animated editing, AVIF *encoding* promise (browser dependent; the
existing convert tool already offers what the browser supports and must say so).

### 3.6 Business documents (new `docs/TOOLS_BUSINESS.md`, category `business`)

Shared design: pure TypeScript "document model" -> `@cantoo/pdf-lib` renderer in a Web Worker. Everything is local; no
data is stored unless the user clicks "Save draft in this browser" (localStorage, per-tool, with a clear-all button on
Privacy; default off). All pages carry "This is a template, not legal or tax advice" text only in the tool UI, never
forced into the PDF.
Money rules: all amounts held as **integer minor units** (cents) with a per-currency exponent table (0 for JPY, 2 for
USD/EUR/GBP/INR, 3 for KWD/BHD); line total = round-half-up(qty x unit price) in minor units; tax computed per
line or on subtotal (user choice, shown); rounding rule printed in the UI; no floating-point arithmetic for money.
Formatting through `Intl.NumberFormat`; the PDF prints the formatted strings that the UI shows.
Fonts: first release uses PDF standard Helvetica and a WinAnsi check that refuses (with the offending characters named)
unsupported text; second release embeds Noto Sans (OFL-1.1, section 4) for broader Latin/Cyrillic/Greek coverage.
No CJK/Arabic/Indic shaping claim until separately tested.

**BIZ-1 `invoice-generator` (P0 after DATA/TXT P0s; first business tool).** Seller/buyer blocks, invoice number,
dates, line items (description, qty, unit price, tax %), discount, shipping, currency, notes, payment terms, optional
logo (PNG/JPEG, size cap, embedded), page breaks for long item lists with repeated header row, totals block.
Accuracy risks: arithmetic/rounding, text overflow/wrapping, multi-page layout, character coverage.
Verification: (1) a **property test** that the totals computed by the model equal an independent BigInt-cents
recomputation for 1 000 seeded random invoices; (2) hand-calculated golden invoices (mixed tax rates, discount,
JPY and KWD exponents, rounding edge `0.005`); (3) extract text of the generated PDF with pdfjs and assert it contains
the exact formatted totals, every line item, and no text clipped (compare against the model's strings); (4) a 120-line
invoice spans pages with header repeat and the right page count; (5) pypdf strict-mode reopen. No sequential
numbering service; "next number" is user-edited.
Acceptance: A4/Letter, 6+ currencies, line-wrap long descriptions, shows totals identical to the on-screen preview,
download file name `invoice-<number>.pdf` sanitised.

**BIZ-2 `receipt-generator` (P1)** (same engine: items, payment method, thermal-width 80 mm and A5 layout).
**BIZ-3 `letter-generator` (P1):** sender/recipient blocks, date, subject, body (plain text with paragraphs, no rich
text in v1), signature line; business-letter and formal templates; verification by text extraction and pagination
checks. **BIZ-4 `quote-estimate` (P2)** (invoice variant), **BIZ-5 `delivery-note` (P2).**
Rejected: contracts/legal documents and any "legal advice" templates (liability and jurisdictional correctness cannot be
verified), payslips/tax forms (statutory correctness), e-invoicing XML formats such as Factur-X/UBL (standards
conformance needs validators and profiles we cannot verify offline in this phase), e-signatures.

### 3.7 Priority summary

| Pri | Items |
|-----|-------|
| P0 | UX-1..UX-6 (+UX-11, UX-12); DATA-1, DATA-2, DATA-3; PDF-1, PDF-2; TXT-1..TXT-5; DEV-1, DEV-2, DEV-3, DEV-4, DEV-7 (YAML part); BIZ-1 |
| P1 | UX-7..UX-10, UX-13..UX-15; DATA-4..DATA-7; PDF-3..PDF-6; TXT-6; DEV-5, DEV-6, DEV-7 (XML/TOML), DEV-9..DEV-12; IMG-1, IMG-2; BIZ-2, BIZ-3 |
| P2 | PDF-7, PDF-8; DATA-8, DATA-9; TXT-7, TXT-8; DEV-13..DEV-16; IMG-3..IMG-5; BIZ-4, BIZ-5; OCR evaluation (section 5) |

---------------------------------------------------------------------------------------------------------------------

## 4. Library recommendations (licence-checked 2026-12-11)

Checked against npm/PyPI registry metadata: `license` field, direct `dependencies`, and the `license` of each transitive
package listed. Sizes are npm `unpackedSize` (not bundle size; the Builder must record the real gzipped contribution of
each in the build report and lazy-load every tool chunk as the existing PDF tools do). "Pin" means: install with
`--save-exact` and commit the lockfile. Versions are the latest at check time; if a newer patch appears, re-run the gate.

### 4.1 Approved (add when the owning increment starts, not before)

| Package | Pin | Licence | Unpacked | Transitive deps and their licences | Used for | Rejected alternatives |
|---------|-----|---------|----------|------------------------------------|----------|-----------------------|
| read-excel-file | 9.3.26 | MIT | 2.8 MB | saxen MIT, fflate MIT, worker-f MIT, unzipper-esm MIT (+ node-int64, graceful-fs; **Builder must confirm both are absent from the `/browser` entry bundle** and licence-check them) | DATA-1 (read XLSX in browser, values only) | xlsx, exceljs (below) |
| write-excel-file | 4.1.13 | MIT | 2.3 MB | fflate MIT, archiver-node MIT (node entry only; verify not bundled via `/browser`) | DATA-2 and every XLSX export | exceljs, xlsx, xlsxwriter (Python, would force server upload) |
| qrcode-generator | 2.0.4 | MIT | 0.55 MB | none | DEV-4 QR generation (SVG/GIF/data-matrix; PNG via canvas) | `qrcode` 1.5.4 (MIT but pulls pngjs, dijkstrajs, **yargs** CLI dependency; larger surface for no benefit) |
| jsqr | 1.4.0 | Apache-2.0 | 0.28 MB | none | DEV-5 QR decode from ImageData | zxing-wasm kept as P2 option for 1D barcodes |
| yaml | 2.9.1 | ISC | 0.69 MB | none | DEV-7 YAML parse/stringify (YAML 1.2, core schema) | js-yaml 5.6.0 (MIT, but depends on `argparse` which is PSF-2.0 - allowed family but an extra package for a CLI we do not use) |
| fast-xml-parser | 5.12.1 | MIT | 1.3 MB | strnum, is-unsafe, xml-naming, fast-xml-builder, @nodable/entities, path-expression-matcher: all MIT | DEV-7 XML <-> JSON | xml2js (stale), DOMParser (no JSON mapping; keep for validation only) |
| smol-toml | 1.9.1 | BSD-3-Clause | 0.14 MB | none | DEV-7 TOML | @iarna/toml (stale), toml (stale) |
| marked | 18.4.1 | MIT | 0.67 MB | none | TXT-6 GFM Markdown to HTML | markdown-it 15.0.3 (MIT, 6 deps, plugin ecosystem unneeded) |
| dompurify | 3.5.1 | `(MPL-2.0 OR Apache-2.0)` | 1.6 MB | @types/trusted-types MIT | TXT-6 sanitise rendered HTML | hand-rolled sanitiser (unsafe) |
| cronstrue | 3.67.0 | MIT | 1.3 MB (mostly locales; import only the `en` entry) | none | DEV-10 human-readable cron | none comparable |
| cron-parser | 5.10.7 | MIT | 0.16 MB | luxon 3.7.2 MIT | DEV-10 next-run computation with IANA zones | croner (not checked), node-cron (server-oriented) |
| culori | 4.0.2 | MIT | n/a | none (already present as dependency of @cantoo/pdf-lib) | DEV-3 colour spaces | hand-written conversions (error-prone for OKLCH) |
| @cantoo/fontkit | 2.0.12 | MIT | 12.5 MB (tree-shaken in use) | dfa MIT, brotli MIT, fflate MIT, restructure MIT | Registering embedded fonts with @cantoo/pdf-lib (BIZ, PDF-3 Unicode) - **only at the increment that embeds a font** | @pdf-lib/fontkit 1.1.1 (MIT, older, pako MIT AND Zlib); pick whichever the installed pdf-lib version documents (the @cantoo README names @cantoo/fontkit) |
| @fontsource/noto-sans (or the raw `.ttf` from the Noto repo) | pin at install | OFL-1.1 | 7 MB (import one weight/subset only) | none | PDF fonts for generated documents, **bundled as a binary asset, never loaded from a CDN** | Inter, Source Sans 3 (also OFL; Noto chosen for the widest script coverage), system fonts (cannot be embedded) |
| @axe-core/playwright (dev only) | pin at install | MPL-2.0 | n/a | axe-core MPL-2.0 | Accessibility test gate; dev-only, not shipped, same status as the existing MPL dev packages | pa11y (heavier) |
| openpyxl (Python, **dev/test fixtures only**) | 3.1.5 | MIT | n/a | et-xmlfile 2.0.0 MIT | Independent oracle that generates XLSX fixtures and re-reads our outputs in CI | none needed at runtime |

Licence-policy notes the maintainer must approve:
1. **OFL-1.1 (fonts)** and **MPL-2.0 (dev-only axe-core, DOMPurify dual option)** are outside the current allowlist in
   `docs/DEPENDENCIES.md`. DOMPurify is dual `MPL-2.0 OR Apache-2.0`; we elect **Apache-2.0** and record that in
   `THIRD_PARTY_NOTICES.md`. OFL fonts may be bundled and embedded in generated PDFs but the OFL text and copyright
   notice must ship in `THIRD_PARTY_NOTICES.md` and `DEPENDENCIES_LICENSES/`; fonts may not be sold standalone (we do
   not). Add `OFL-1.1` to the allowlist **for font assets only**. This needs the maintainer's explicit yes before the
   first font is added (CLAUDE.md section 6: "every font... reviewed separately").
2. Any `/browser` bundle that accidentally includes a Node-only dependency (archiver-node, unzipper-esm) is a defect
   to fix by import path, not a reason to accept the extra code.

### 4.2 Already installed and reused (no new licence work)
@cantoo/pdf-lib 2.11.1 (MIT; also provides PDF encrypt/decrypt for PDF-5/6), pdfjs-dist 6.5.438 (Apache-2.0; text
extraction PDF-1), fflate 0.8.4 (MIT; ZIP output), pypdf 7.3.1 (BSD-3; backend optimiser and dev-test oracle).

### 4.3 Considered and NOT adopted (with reason)

| Package | Licence (checked) | Decision and reason |
|---------|-------------------|---------------------|
| **xlsx (SheetJS) 0.18.5 from npm** | Apache-2.0 on npm | **Rejected.** The npm registry copy is frozen at 0.18.5; the maintainer moved current releases to their own CDN/tarball distribution and stopped publishing to npm, so the npm version carries known published security advisories (prototype pollution and ReDoS reports fixed only in the later off-npm releases; Builder: confirm with `npm audit` if anyone proposes it). Installing from a vendor URL would break reproducible/lockfile-and-audit policy, and "community edition" file terms differ across versions. Our two needs (read values, write plain XLSX) are covered by read-/write-excel-file. |
| **exceljs 4.4.0** | MIT | Rejected: 21.8 MB unpacked, Node-stream oriented (archiver, unzipper, tmp, fast-csv), last release 2023, large bundle for features we do not need (styles/formulas we do not promise). Reconsider only if formatting-preserving edits become a requirement; then prefer backend openpyxl (MIT). |
| papaparse 5.7.1 | MIT, zero deps, 0.27 MB | **Not needed now.** `lib/dev/csv.ts` is tested (116 Vitest cases, `__proto__` bug fixed). Keep one CSV implementation; add delimiter sniffing and encoding detection to it. Revisit papaparse only if streaming parse of > 100 MB CSV is required (it would then be approved without a licence concern). |
| diff (jsdiff) 9.0.0 | BSD-3-Clause | Not added at runtime; existing `diff.ts` is extended (DEV-11). Allowed as a dev-only oracle in tests. |
| js-yaml 5.6.0 | MIT (argparse PSF-2.0) | Superseded by `yaml` (see table). |
| qrcode 1.5.4 | MIT (yargs, pngjs, dijkstrajs) | Superseded by qrcode-generator. |
| markdown-it 15.0.3 | MIT (+ entities BSD-2-Clause, others MIT) | Superseded by marked. |
| zxing-wasm 3.1.9 | MIT wrapper around ZXing-C++ (Apache-2.0) | **P2 candidate** for 1D/2D barcodes (3.6 MB incl. wasm; CSP already has `wasm-unsafe-eval`). Needs the wasm binary hosted locally (no CDN fetch, which this library does by default - must set the locate-file option) and a licence read of the bundled wasm. Not needed for QR (jsQR suffices). |
| @zxing/library 0.23.0 | Apache-2.0 | Rejected: 11.9 MB, older port. |
| unpdf 3.0.0 | MIT | Rejected: wrapper over pdfjs-dist we already have. |
| jszip 3.10.2 | `(MIT OR GPL-3.0-or-later)` | Rejected: dual licence with GPL option; fflate already covers ZIP. (If ever used, elect MIT explicitly.) |
| fpdf2 2.9.0 (Python) | LGPL-3.0 | Rejected: LGPL. |
| reportlab 5.1.3 (Python) | BSD | Not needed (documents are built in the browser). Would also pull Pillow >= 13. |
| pikepdf 10.18.4 (Python) | MPL-2.0 | Rejected: MPL plus a native QPDF/libqpdf wheel dependency; pypdf already covers structural work. |
| pypdfium2 5.15.2 (Python) | BSD-3 / Apache-2.0 + bundled PDFium notices | Not needed; pdf.js renders in the browser. Keep as a possible server-side rasteriser after a notices review. |
| cryptography 51.0.1 (Python) | `Apache-2.0 OR BSD-3-Clause` | Dev/test oracle only (decrypt PDFs produced by PDF-5). Not in runtime images, preserving the Phase 2 decision. |
| ajv 8.20.0 | MIT | P2 only; runtime code generation conflicts with strict CSP (see DEV-15). |
| tesseract.js 7.0.0 + tesseract.js-core 6.1.2 | Apache-2.0 / Apache-2.0 | See section 5 (OCR, deferred). Transitive deps seen: bmp-js MIT, idb-keyval Apache-2.0, wasm-feature-detect Apache-2.0, zlibjs MIT, is-url MIT, node-fetch MIT, opencollective-postinstall MIT, regenerator-runtime MIT. The `opencollective-postinstall` install script prints a donation banner (supply-chain hygiene: install with `--ignore-scripts`). |
| python-calamine 0.10.0, xlsxwriter 3.3.5 (Python) | MIT / BSD-2 | Not adopted; backend spreadsheet path is not justified while browser libraries suffice (re-evaluate if 25 MB / 200 k-row browser caps prove too tight in real use). |

### 4.4 Process requirements for the Builder on every dependency
Install pinned; run `npm run licenses` and `npm audit --omit=dev`; open the installed `LICENSE` file and `package.json`
of the package **and** each transitive production dependency; check for `postinstall` scripts and bundled binaries
(wasm, fonts, data); add the row to `docs/DEPENDENCIES.md` and `THIRD_PARTY_NOTICES.md`; regenerate the SBOM; record
real gzipped bundle impact. A package whose bundled browser build pulls code that is not on the allowlist is not
adopted. If anything differs from the table above, the table is wrong - stop and report.

---------------------------------------------------------------------------------------------------------------------

## 5. Rejected, deferred, and conditional items

| Item | Decision | Reason / condition to revisit |
|------|----------|-------------------------------|
| **OCR (image and scanned PDF to text)** | **Deferred; not in the next 10 increments.** | Accuracy depends on language, scan quality, layout; "high accuracy" cannot be promised. Candidate engine tesseract.js 7.0.0 (Apache-2.0) + `tesseract.js-core` (Apache-2.0); language data `tessdata_fast` repository ships an Apache-2.0 LICENSE (read 2026-12-11), but the Builder must verify per-language files and that the library does **not fetch language data from a CDN** (default does; must be self-hosted, `langPath`). Gate before any build: (1) maintainer approves licence review of engine + wasm + traineddata; (2) a committed labelled corpus (>= 100 pages: clean print, phone photo, low-res, skewed, two-column, English only first) with ground truth; (3) measured character and word error rate reported in docs for each class; (4) CPU/memory behaviour in a Worker with cancel; (5) UI states it is best-effort and shows confidence. PaddleOCR stays rejected for now (Python, multiple model weights with separate licences, large). If measured accuracy on photos is poor, ship only "clean printed text" with that limit stated, or not at all. |
| Video/audio tools | Rejected for this horizon | FFmpeg licensing is explicitly deferred by CLAUDE.md; ffmpeg.wasm builds can be GPL/LGPL mixes. Revisit with a legal decision, not before. |
| PDF to Word/Excel/PPT, Word/Excel/PPT to PDF | Rejected | No permissively licensed offline engine reproduces layout faithfully; LibreOffice is MPL/LGPL, heavy, and a security risk for server-side conversion. |
| PDF redaction, signing, PDF/A, true compress | Rejected / deferred | Cannot be verified to the required level; see 3.1. |
| HEIC, RAW, background removal, AI upscaling, speech-to-text | Rejected | Patent/LGPL codecs or ML weights; accuracy not objectively assertable here. |
| Legal documents, contracts, payroll, e-invoice XML | Rejected | Correctness is jurisdictional; we cannot verify. |
| Accounts, cloud save, sharing links, analytics, ads | Rejected | Violates the product promise. |
| URL fetchers (header checker, screenshot, link checker, "convert from URL") | Rejected | SSRF and third-party requests. |
| `.xls`, `.ods`, password-protected `.xlsx` | Deferred | No vetted permissive parser identified; large attack surface. |
| Passphrase generator | Deferred | Needs a word list with an acceptable licence (EFF list is CC BY 3.0, attribution required) - maintainer decision. |
| Backend database, queue, Redis | Rejected | No requirement (CLAUDE.md section 3). |
| Pixel-perfect claims for any renderer | Rejected | pdf.js and canvas output differ across browsers; state limits instead. |

---------------------------------------------------------------------------------------------------------------------

## 6. Recommended build order (small, independently shippable increments)

General rule for every increment: follow CLAUDE.md "How to work" (inspect, propose scope, implement, test, document),
update `docs/PROJECT_STATUS.md` and the relevant `docs/TOOLS_*.md`, run the full existing gates (backend ruff/mypy/pytest,
frontend eslint/prettier/tsc/vitest/build/playwright desktop + Pixel 7, `npm audit`, licence check) and report exact
results. Do not commit or push. A "DoD" below is **in addition** to that rule and to the Quality bar in section 1.
Phase 6 (rate limiting, container hardening, deployment) is intentionally after Increment 12; the only server tool
remains `optimize-pdf`, and Phase 5 adds no backend route.

| # | Increment | Scope | Definition of done (extra) |
|---|-----------|-------|----------------------------|
| 1 | **Static catalogue + Home/ToolShell** (UX-1, UX-2, UX-3, UX-4, UX-10 partial) | Registry `keywords` field + generated `tools.json` with CI drift check; grouped Home, chips, URL-state search; `ToolShell` wrapper applied to all 21 existing tools without behavioural change. | All existing Playwright specs pass unchanged (except selectors you must justify); browser tools work with backend stopped; each tool route has exactly one h1, mode badge, Limits, Privacy; axe has 0 serious/critical violations on Home and 3 tool pages (devDep added with licence note); no horizontal scroll at 360 px. |
| 2 | **Shared FileDrop + result panel** (UX-5, UX-6) | Migrate PDF, image and CSV tools to shared components. | Keyboard-only upload test; "Start over" resets; error messages unchanged or better; no regression in the 82 existing e2e tests. |
| 3 | **Theme, SEO, privacy, saved tools** (UX-7, UX-8, UX-11, UX-12, UX-13, UX-14) | Dark mode, per-route titles/meta + static sitemap/robots/head prerender, generated privacy page, favourites/recent, error boundary and 404. | Contrast check in both themes; unique title/description test; cross-origin-request test passes; privacy page lists server tools from data; corrupt localStorage does not crash. |
| 4 | **Text tools batch A** (TXT-1, TXT-2, TXT-5, TXT-3, TXT-4) | Case, word count, line tools, find/replace, regex tester (worker with timeout). | Fixtures listed above pass; ReDoS test returns "timed out" within 3 s and the page stays responsive; Unicode fixtures (emoji ZWJ, Turkish i, combining marks) pass. |
| 5 | **Developer batch A** (DEV-1 JWT decode, DEV-2 timestamp, DEV-3 colour) | Plus culori as direct dependency. | RFC/spec vectors and committed Python-generated expected tables pass; `alg:none` never shown as valid; DST table passes. |
| 6 | **Spreadsheet core** (DATA-1 XLSX->CSV, DATA-2 CSV->XLSX) | Workbook/table model, worker runner, read/write-excel-file with bundle check, zip-bomb guards, openpyxl fixture generator (dev) with committed fixtures and expected CSVs. | Byte-for-byte expected CSV match for all fixtures; cell-type assertions in re-read; formula-looking text stays text; limits documented; 25 MB / 200 k row cap enforced with tested messages; bundle report shows library only loads on these tools; `docs/TOOLS_DATA.md` created. |
| 7 | **Duplicate remover** (DATA-3) | CSV and XLSX in/out, key columns, flag-or-remove, removed-rows file, report. | Property tests green; pandas-generated expected files match; row conservation test; UI lists normalisation rules. |
| 8 | **PDF text + page numbers** (PDF-1, PDF-2) | Text extraction with scan detection; page numbers with rotation-safe placement. | pypdf cross-check test script documented and run; rotated/offset-MediaBox pixel-region tests pass for all four rotations; scanned fixture gives the explicit message. |
| 9 | **QR + data formats** (DEV-4, DEV-5, DEV-7 YAML+XML+TOML) | qrcode-generator, jsQR, yaml, fast-xml-parser, smol-toml. | QR round-trip matrix passes (including emoji, level H, degraded images); format round trips and hostile inputs (entity expansion, depth, `__proto__`) pass; lossy-conversion list shown in UI. |
| 10 | **Invoice generator** (BIZ-1) | Money model, renderer in worker, Helvetica/WinAnsi guard, logo, multi-page. Font embedding postponed unless the maintainer approved OFL. | 1 000-invoice property test equals BigInt-cents oracle; golden invoices incl. JPY and KWD; PDF text-extraction assertions; 120-line multi-page test; unsupported characters rejected with names. |
| 11 | **Spreadsheet tools batch B** (DATA-4, DATA-5, DATA-6, DATA-7) | Merge/split, clean, sort/filter, compare. One tool at a time inside this increment if large. | Each has its oracle test; compare-then-apply-diff equals target; every operation idempotence/conservation test present. |
| 12 | **PDF batch B** (PDF-4 metadata, PDF-3 watermark, PDF-5/6 protect/unlock) | Per section 3.1. | Strip-metadata verified with pypdf for Info and XMP; encrypt/decrypt round trip and wrong-password test; dev-only `cryptography` oracle documented; other PDF tools' encrypted-file message links to Unlock PDF. |
| 13+ | Developer batch B (DEV-6, 9, 10, 11, 12), TXT-6, IMG-1/2, BIZ-2/3, then P2 items, then OCR evaluation if the maintainer opens that gate. | Order may be adjusted by maintainer. | As above. |

Then Phase 6 as already defined in `docs/ROADMAP.md`.

---------------------------------------------------------------------------------------------------------------------

## 7. Acceptance-review checklist (used by the Product Owner on each increment)

Evidence must be shown, not asserted. A single "no" on a **bold** line blocks acceptance.

**Scope and honesty**
- [ ] Changes match the increment scope; no unrelated refactors; no placeholder buttons or fake progress.
- [ ] **Every claim in docs/UI is backed by a test or measurement; no invented ratios or accuracy numbers.**
- [ ] Limits text exists on the tool page, in the registry `limits.notes`, and in `docs/TOOLS_*.md`, and they agree.
- [ ] Processing mode correct and visible; privacy text generated from the registry; "no upload" holds (Playwright network
      assertion shows no request carrying file bytes for browser tools).

**Correctness**
- [ ] **Each new tool has the oracle named in this backlog (independent library, spec vectors, or hand-computed golden file),
      and the test fails if the logic is broken (reviewer mutates one rule and confirms a test goes red).**
- [ ] Output inspected, not just status: downloaded files are re-parsed in the e2e test (PDF page count/text, XLSX cells,
      CSV bytes, image pixels, decoded QR).
- [ ] Empty, malformed, hostile, oversize, Unicode/odd-filename, boundary and multi-file cases tested; failure leaves no
      partial download and no stuck UI.
- [ ] No silent data change: change counts/reports are accurate (recounted in tests).

**Security**
- [ ] **No `innerHTML`/`dangerouslySetInnerHTML` with unsanitised content; Markdown/SVG paths use the sanitiser or `<img>`
      context; XSS payload test exists where HTML is rendered.**
- [ ] Parser limits (size, entries, depth, rows) enforced before heavy work; zip-bomb and entity-expansion tests where relevant.
- [ ] No new network origins, CDN fonts, or telemetry; CSP unchanged or tightened (no `unsafe-eval`).
- [ ] No secrets, file contents or user text in logs or error messages.

**Dependencies and licensing**
- [ ] **Each new package is in section 4.1 (or approved by the maintainer after a new check), pinned, with row in
      `docs/DEPENDENCIES.md`, `THIRD_PARTY_NOTICES.md` updated, SBOM regenerated.**
- [ ] `npm run licenses` and `npm audit --omit=dev` clean; transitive and install scripts reviewed; bundle report shows the
      library is lazy-loaded only on its tools; no Node-only code in the browser bundle.

**UX and accessibility**
- [ ] Works at 360 px and desktop; no horizontal scroll; touch targets >= 44 px.
- [ ] Keyboard-only run-through completed (upload, run, download, start over); visible focus; labelled controls;
      errors and results announced via `aria-live`.
- [ ] axe: 0 serious/critical violations in light and dark; contrast >= 4.5:1.
- [ ] Empty, loading, error and success states all exist and read plainly; "Process another file" works.

**Quality gates (exact output pasted in the report)**
- [ ] backend: `ruff check`, `ruff format --check`, `mypy --strict`, `pytest` (counts reported, none skipped silently).
- [ ] frontend: `eslint`, `prettier --check`, `tsc -b`, `vitest run`, `npm run build`, `npx playwright test` (desktop + Pixel 7).
- [ ] OpenAPI/`schema.d.ts` and `tools.json` drift checks pass.
- [ ] `docs/PROJECT_STATUS.md` updated with what changed, commands and actual results, known issues, "not verified" list
      (browsers other than Chromium remain listed as unverified until tested), next task.
- [ ] Nothing committed, pushed or deployed.

**Reporting format** (CLAUDE.md section 14): completed work, files changed, commands run, tests passed/failed, remaining
limitations, next recommendation. Failed or skipped checks are reported as such.
