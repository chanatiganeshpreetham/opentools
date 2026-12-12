# PDF tools (Phase 2)

Seven tools run **in the browser** (nothing is uploaded) and one runs on the **server**. IDs match the backend
registry (`GET /api/v1/tools`).

| Tool ID | Mode | Library | What it does |
|---------|------|---------|--------------|
| `merge-pdf` | browser | @cantoo/pdf-lib | Concatenate PDFs in a user-chosen order (Up/Down buttons). |
| `split-pdf` | browser | @cantoo/pdf-lib, fflate | One PDF per range (`1-3,5`), one PDF with the listed pages, or one per page. Several outputs are packed in a ZIP. |
| `rotate-pdf` | browser | @cantoo/pdf-lib | Adds 90/180/270° to the page `/Rotate` value for all or selected pages. |
| `reorder-pdf` | browser | @cantoo/pdf-lib | New order must list every page exactly once. |
| `delete-pdf-pages` | browser | @cantoo/pdf-lib | Removes listed pages; refuses to delete all. |
| `pdf-to-images` | browser | pdfjs-dist | Renders pages to PNG or JPEG at 72/150/200/300 DPI; ZIP when more than one page. Cancelable. |
| `images-to-pdf` | browser | @cantoo/pdf-lib | JPEG/PNG/WebP, one per page; A4, Letter or match-image page size. |
| `optimize-pdf` | **server** | pypdf | Lossless structural optimization (see below). |

Page specs: 1-based, comma separated, `8-` means "to the end". Invalid, reversed, zero or out-of-range parts give
a specific error and no output.

## Processing decisions
- Browser first (privacy; no upload). Server only for optimization, which exercises the isolated-job pipeline.
- No Web Workers yet: very large files can freeze the tab while processing (UI shows "Working…"). Moving
  pdf-lib work into a worker is a known follow-up.
- pdf.js assets (CJK cmaps, standard fonts, wasm decoders) are copied to `public/pdfjs` at build time
  (`scripts/copy-pdfjs-assets.mjs`) so rendering needs no CDN and works under the CSP.

## Optimize PDF (server)
`POST /api/v1/tools/optimize-pdf`, raw body `Content-Type: application/pdf`, response is the PDF with headers
`X-Original-Size`, `X-Optimized-Size`, `X-Optimization-Result` (`reduced` or `no-gain`).
- Validation: size (streamed, default 50 MB), `application/pdf` type, `%PDF-` signature, page limit (1000),
  encrypted PDFs rejected (`encrypted_pdf`), damaged PDFs `processing_error`.
- Parsing runs in a separate spawned process with a hard timeout (default 120 s, process is killed) and, on Linux,
  an address-space limit (`OPENTOOLS_JOB_MEMORY_MB`). Concurrency is capped (`OPENTOOLS_MAX_CONCURRENT_JOBS`, 503
  `busy` beyond it). The job directory is deleted in a `finally` block; the TTL sweeper is the backstop.
- It recompresses content streams, merges identical objects and drops unreferenced ones. **It never
  recompresses images**, so image-heavy or scanned PDFs usually do not shrink. If the result is not smaller the
  original is returned unchanged. No compression ratio is promised or measured on a corpus.

## Known limitations (honest list)
- Merge/split/reorder/delete copy pages into a new document. Document-level structures such as bookmarks/outline,
  form (AcroForm) data, tagged-PDF structure and document metadata are **not preserved**; page annotations
  were **not tested**. Rotate edits the original document, so those structures stay.
- Encrypted PDFs are rejected everywhere (including owner-password-only files). Truncated files (no `startxref`
  near the end) are rejected because the library would silently "recover" and could drop content.
- Browser limits: 100 MB per file, 300 MB total for merge, 50 files, 2000 pages; render capped at 40 megapixels
  per page; images capped at 100 megapixels. These protect the tab; they are not security limits.
- pdf.js rendering can differ from other viewers (fonts, transparency, annotations); it is not pixel-identical
  to any reference renderer.
- Images to PDF: only JPEG, PNG, WebP (no GIF/TIFF/HEIC/SVG). PNG and upright JPEG are embedded without
  re-encoding. WebP is decoded and stored as PNG. JPEGs with an EXIF rotation flag are redrawn upright and
  **re-encoded as JPEG (quality 0.95, lossy)**. CMYK JPEG and 16-bit PNG handling were not tested.
- Tested only in Chromium (desktop and Pixel 7 emulation). Firefox and Safari are untested.
- Fixtures are generated programmatically (blank/marked pages, solid-colour images). No real-world PDF corpus has
  been tested, so behavior on unusual producer output is unknown.

## Tests
- Vitest (`src/lib/pdf/*.test.ts`, 59 cases): page-spec parsing, merge/split/rotate/reorder/delete/extract,
  encrypted, empty, garbage and truncated inputs, image header parsing, EXIF orientation (both byte orders), image
  to PDF page geometry, ZIP naming.
- Playwright (`e2e/pdf-tools.spec.ts`, 15 scenarios x desktop and mobile (30 runs)): every tool through the UI, downloads
  re-parsed; PDF to images checked by decoding the PNG and sampling pixels (red half/white half), rotated page
  dimension swap, DPI scaling, oversize refusal; EXIF-rotated JPEG ends upright; optimize against the live backend.
- Pytest (`backend/tests/test_optimize.py`, 16 cases): reduction with content and order preserved, no-gain,
  encrypted (pypdf- and AES-256 pdf-lib-produced), corrupt, truncated, empty, wrong signature/type, oversize,
  page limit, busy, timeout kill, job-directory cleanup.
- Independent check: outputs of merge/split/rotate/reorder/delete/images-to-pdf were re-read with pypdf in strict
  mode; page counts, order, sizes and `/Rotate` matched.

## Increment 8 additions: text extraction and page numbers (browser, nothing uploaded)

### `pdf-extract-text` (Extract text from PDF)
- pdf.js reads the text objects stored in the PDF (`src/lib/pdf/extractText.ts`; the browser loader is
  `extractTextBrowser.ts`, shared opener `pdfjsDoc.ts`). Output is a UTF-8 `.txt`, optional `--- Page N ---` lines,
  optional page selection (`1-3,5`, in the order given).
- Scan detection: a page with no non-space text is reported ("Pages 2, 4 have no selectable text and may be scanned
  images"). If every selected page is empty the tool says there is nothing to extract and that there is NO OCR. It
  never invents text. Pages whose text is more than 30% private-use or replacement characters are flagged as
  probably unreadable because of the font encoding.
- Limits and honesty: text comes out in content-stream order, which is not always reading order (columns, tables,
  forms); hyphenation is not repaired; invisible text in a PDF is still extracted. Encrypted PDFs are rejected.
- Tests: `src/lib/pdf/text.test.ts` writes real PDFs with pdf-lib and reads them back with pdf.js (legacy build in
  Node): line breaks, multi-page order, page selection, blank-page detection, cancellation, markup-looking text kept
  verbatim. Playwright (`e2e/pdf-text.spec.ts`) runs the real pdf.js worker in Chromium.

### `pdf-page-numbers` (Add page numbers to PDF)
- Black Helvetica numbers, formats `1`, `Page 1`, `1 of N`, `Page 1 of N`; six positions; first number; page
  selection (for example `2-` to skip a cover); font size 6 to 72; margin from the page edge (default 36 pt).
  "N" is the last number shown, so it counts only the numbered pages.
- Drawn relative to the visible (crop) box and counter-rotated by the page `/Rotate` so numbers are upright and in
  the requested corner on rotated pages (`src/lib/pdf/pageNumbers.ts`).
- Verified against an oracle: for rotations 0/90/180/270, all six positions, the position and orientation of the
  number are measured by pdf.js in DISPLAYED coordinates (viewport transform) and compared with the expected values
  (24 position checks); an offset crop box; 300 pages; text, page count and sizes unchanged; invalid options;
  encrypted/empty/damaged input. Playwright adds numbers on rotated pages and reads them back through the extract tool.
- Limits: standard Helvetica only (digits and ASCII "Page"/"of"); numbers are drawn on top of the page and can overlap
  content near the edge; no custom fonts or Roman numerals.

### `pdf-metadata` (PDF metadata; browser, nothing uploaded)
Shows what is in the file before the user acts: Info fields (Title, Author, Subject, Keywords, Creator, Producer), creation
and modification dates, custom Info keys, whether an XMP packet exists and its size, application-private data (PieceInfo)
and pages carrying their own metadata. Two actions:
- Edit fields: set or clear the six text fields. Dates and custom keys are left alone. Because viewers may prefer XMP,
  there is a checkbox (on by default when an XMP packet exists) to remove the packet too.
- Remove all metadata: deletes the whole Info dictionary (including dates and custom keys), the catalog XMP packet, catalog
  and page-level PieceInfo and page-level /Metadata streams, and deletes the orphaned objects. It does NOT touch page
  content, so names printed on the pages stay. Output is written without object streams so the removal can be checked.
Verification: `metadata.test.ts` (8 tests) searches the output bytes for planted secrets in the Info dict, a custom key, the
catalog XMP, a page XMP and PieceInfo (none survive); idempotence; Unicode round trip; Info creation when missing; garbage,
empty and encrypted input. `frontend/scripts/verify_pdf_metadata_with_pypdf.py`: pypdf finds no `/Info`, no catalog
`/Metadata` or `/PieceInfo`, no page `/Metadata`, the same page count and the same extracted text for the stripped file, and
the edited title/author/XMP as expected (0 failures). `e2e/pdf-metadata.spec.ts`: 3 scenarios x 2 projects.
Not verified: files from other producers with incremental updates or hybrid xref streams beyond what pdf-lib rewrites;
signed PDFs lose their signature validity when modified (any edit does).

### PDF text extraction: pypdf cross-check (added 2026-12-12)
`frontend/scripts/verify_pdf_text_with_pypdf.py` compares, page by page, the set of words extracted by the tool (pdf.js)
with pypdf on 6 generated PDFs (plain, blank page between, 15-line page, symbols, page-numbered, rotated): 12 pages,
0 mismatches. Word sets are compared because the two extractors order lines differently. A real image-only PDF (an embedded
PNG, no text objects) is now reported as "no text". Still unverified: scans from real scanners and unusual fonts; only
generated PDFs were used.

## Batch C additions (2026-12-12, browser, nothing uploaded)
- **Split PDF, "by size" mode** (`src/lib/pdf/sizeSplit.ts`): consecutive pages are grouped so each saved part is at most the
  limit (measured by actually saving, found by doubling then bisection). Page order is kept and no page is lost or repeated;
  tests check every part's real size, that parts are maximal (the next page would not have fitted) and the page identity
  sequence. A single page larger than the limit is written alone and reported. Parts can total more than the original because
  shared fonts/images are copied into each part.
- **Crop PDF**: sets the CropBox (visible area) from margins in mm, inches or points, as seen on screen; page rotation is
  accounted for. Content outside the box stays in the file and is recoverable, which the tool says. Verified with pypdf
  (`scripts/verify_crop_pypdf.py`): displayed margins equal the requested ones for /Rotate 0, 90, 180 and 270.

## Known difference: bytes before the PDF header
Browser tools accept a PDF that has a few junk bytes before `%PDF-` (the PDF library tolerates it). The server-side optimizer
checks the file signature at byte 0 and answers 415 for such a file; this is deliberate (the signature check is a security
control) and not relaxed. Open and re-save the file in a PDF viewer, or run it through any browser tool such as Merge or Rotate,
to get a clean file first.

## PDF watermark
Stamps text on all or chosen pages: angle 0, 45 or -45 degrees, opacity, size, grey level. Uses the standard Helvetica font only, so
text must be in the WinAnsi (Latin-1 style) character set; other characters (for example Chinese, Arabic, emoji) are refused with the
offending characters named, because embedding a font was ruled out. Page rotation and crop boxes are respected (checked with pdf.js
for rotations 0/90/180/270). Text is limited to 60 characters; a mark wider than the page is reported. The mark is real page content,
not removable metadata, but it can be removed by editing the PDF; it does not make the document secure.

## Protect PDF and Unlock PDF (server, qpdf)
`POST /api/v1/tools/protect-pdf` and `POST /api/v1/tools/unlock-pdf`, `multipart/form-data`; response `application/pdf` named `protected.pdf` /
`unlocked.pdf`. Both upload the file and the password to the server (badge: Server); nothing is kept after the response.

| Field | Protect | Unlock |
|-------|---------|--------|
| `password` | required, 1-127 UTF-8 bytes, no control characters, must not start with `-`, `@`, `#` or start/end with a space | optional (blank for owner-only files), at most 256 bytes |
| `owner_password` | optional, same rules, must differ | not accepted |
| `allow_print`, `allow_copy`, `allow_modify`, `allow_annotate` | `true`/`false`, default `true` | not accepted |
| `file` | the PDF, last part | the PDF, last part |

Errors (envelope `{error:{code,message,request_id}}`): `validation_error` 400, `unsupported_format` 415, `limit_exceeded` 413,
`already_encrypted`, `not_encrypted`, `password_required`, `wrong_password`, `unsupported_encryption`, `processing_error` 422,
`too_many_attempts` and `rate_limited` and `client_busy` 429, `busy` and `tool_unavailable` 503, `timeout` 504.

Honest notes: AES-256 output (very old viewers cannot open it); a forgotten password cannot be recovered; permission flags are advisory;
Unlock removes restrictions from owner-only files, and rewriting a file invalidates digital signatures; certificate-encrypted PDFs are not supported;
Unlock reads RC4-40/128, AES-128 and AES-256 and always writes a fully decrypted file; Unicode passwords are sent as UTF-8 and are not normalised,
so a password typed with a different Unicode normalisation form (NFC/NFD) is a different password. Encrypted PDFs given to any other PDF tool are
rejected with a message that points to Unlock PDF.

Tests: `backend/tests/test_lock.py` (stand-in qpdf built on pypdf and `cryptography`; error paths, secrecy, cleanup, limits),
`test_attempts.py`, and `test_lock_qpdf.py` (real qpdf with qpdf and pypdf as oracles; skipped if the binary is missing, fails in CI if missing).

## Compare two PDFs (2026-12-12): IMPLEMENTED locally, awaiting review

`compare-pdfs` (`lib/pdf/compare.ts`) extracts text with the existing pdf.js text extractor and diffs lines with the existing
Myers diff, keeping the page of each line. Blank lines are ignored. It flags layout-only differences (same words after removing
spaces and line breaks), different page counts, and PDFs with no text (scans; no OCR). It does not compare images, fonts or
layout. Oracle: Python dynamic-programming LCS length on 120 random pairs (unchanged = LCS, both sides reconstructed, pages
tracked). Up to 2000 changed lines (the diff library's limit). Playwright covers changed, identical, scanned and damaged inputs.
