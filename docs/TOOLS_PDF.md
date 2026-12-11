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
