# Feature-to-library mapping

Scope: the OpenTools repository at commit `dfa4b9f` (86 registered tools: 83 browser-only, 3 backend). Versions are the
installed versions read from `node_modules/*/package.json` and the Python venv, not the ranges in the manifests.
Usage was verified by searching `frontend/src`, `frontend/scripts` and `backend/app` for real imports.

**How to read the reasons in this set of documents**

- **[Documented]** the reason is written down in `CLAUDE.md`, `docs/DEPENDENCIES.md` or another repo document.
- **[Assessment]** the reason is my engineering assessment from reading the code. It is not a recorded historical decision.
  If a reason is not marked, it is a fact about the code (what is imported, where, how).

Status words used for dependencies: **active** (imported by shipped code), **indirect** (installed only because
another package needs it), **build-time** (used to build or test, not shipped), **not adopted** (considered or
mentioned in docs, not in the code).

## 1. The big picture

Most tools need no library at all: they use browser APIs (Canvas, WebCrypto, `Intl`) plus code written in this
repo. Third-party code is concentrated in four places.

| Concern | Library | Where it lives |
| --- | --- | --- |
| Write and change PDFs in the browser | `@cantoo/pdf-lib` 2.11.1 | `frontend/src/lib/pdf/**` |
| Read and render PDFs in the browser | `pdfjs-dist` 6.5.438 | `frontend/src/lib/pdf/pdfjsDoc.ts`, `render.ts`, `thumbs.ts` |
| Spreadsheets and ZIP | `read-excel-file`, `write-excel-file`, `fflate` | `frontend/src/lib/data/**`, `lib/zip.ts` |
| Server-side PDF jobs | FastAPI, pypdf, qpdf (binary), python-multipart | `backend/app/**` |

## 2. Backend tools (3 of 86)

| Tool id | What it does | Libraries | Where | Essential or replaceable |
| --- | --- | --- | --- | --- |
| `optimize-pdf` ("Compress PDF") | Lossless structural clean-up: recompresses uncompressed content streams, merges identical objects, drops unreferenced ones. It does not recompress images. | FastAPI (route), pydantic (settings and schemas), `pypdf` 7.3.1 (the work), `multiprocessing` spawn + `resource` (isolation, stdlib) | Route `backend/app/api/pdf_routes.py`; service `backend/app/tools/pdf/service.py` (`PdfOptimizeService.process`); worker `backend/app/tools/pdf/optimize.py` (`optimize_file`); isolation `backend/app/tools/runner.py` (`run_isolated`) | pypdf is replaceable (see "Observations" below). FastAPI/pydantic are the platform. |
| `protect-pdf` | Adds an AES-256 password. | FastAPI, `python-multipart` 0.0.34 (parses the form), `qpdf` (command-line binary from Debian), stdlib `subprocess` | Route `pdf_routes.py` (protect handler); form parsing `backend/app/tools/pdf/form.py`; service `backend/app/tools/pdf/lock.py`; qpdf wrapper `backend/app/tools/qpdf.py` (`Qpdf.run`) | qpdf is essential: pypdf cannot write AES without the optional `cryptography` package, which is deliberately not installed at runtime [Documented in `docs/DEPENDENCIES.md`]. |
| `unlock-pdf` | Removes a password when the user supplies the correct one. One attempt per request, with lockouts. | Same as protect, plus the in-repo attempt tracker | `backend/app/tools/pdf/lock.py`, `backend/app/core/attempts.py` (`AttemptTracker`), `backend/app/core/ratelimit.py` | Same. |

Cross-cutting backend libraries (all tools): `uvicorn` 0.56.0 (server, started by `CMD` in `backend/Dockerfile`),
`starlette` 1.10.0 (indirect, but imported directly by `app/core/headers.py`, `middleware.py`, `ratelimit.py` and
`errors.py`), `pydantic-settings` 2.16.4 (`app/core/config.py`, `Settings`), FastAPI's `CORSMiddleware`
(`app/main.py`). Everything else (rate limiting, lockouts, job storage, upload validation, security headers) is
written in this repo; no third-party package is used for it.

## 3. PDF tools that run in the browser (17)

Two libraries cooperate: `@cantoo/pdf-lib` writes and edits, `pdfjs-dist` reads and renders. `fflate` zips
multi-file results.

| Tool id | Libraries | Where (functions or files) |
| --- | --- | --- |
| `merge-pdf` | pdf-lib (`PDFDocument.load`, `copyPages`) | `lib/pdf/ops.ts`; UI `tools/MergePdf.tsx` |
| `split-pdf` | pdf-lib, fflate (ZIP of parts) | `lib/pdf/ops.ts`, `lib/pdf/sizeSplit.ts`, `lib/pdf/ranges.ts`, `lib/zip.ts`; UI `tools/SplitPdf.tsx` |
| `rotate-pdf`, `reorder-pdf`, `delete-pdf-pages` | pdf-lib (`page.setRotation`, page copy) | `lib/pdf/ops.ts`; UI `tools/PageEditTools.tsx` |
| `organize-pdf` | pdf-lib (export), pdfjs-dist (thumbnails, one shared `PDFWorker`) | `lib/pdf/organize.ts`, `lib/pdf/thumbs.ts`; UI `tools/organize/*` |
| `crop-pdf` | pdf-lib | `cropPdf` in `lib/pdf/sizeSplit.ts`; UI `tools/CropPdf.tsx` |
| `pdf-to-images` | pdfjs-dist (render to canvas), Canvas `toBlob`, fflate | `lib/pdf/render.ts`, `lib/zip.ts`; UI `tools/PdfToImages.tsx` |
| `images-to-pdf` | pdf-lib (`embedJpg`, `embedPng`); `imagePrep.ts` and `imageinfo.ts` are in-repo helpers (format sniffing, JPEG orientation) | `lib/pdf/images.ts`, `lib/pdf/imagePrep.ts`, `lib/pdf/imageinfo.ts` |
| `pdf-extract-text` | pdfjs-dist (`getTextContent`) | `lib/pdf/extractTextBrowser.ts`, `lib/pdf/extractText.ts` |
| `compare-pdfs` | pdfjs-dist (text), in-repo Myers diff | `lib/pdf/compare.ts` imports `diffLines` from `lib/dev/diff.ts` |
| `pdf-metadata` | pdf-lib | `lib/pdf/metadata.ts` |
| `pdf-page-numbers` | pdf-lib (`drawText`, built-in Helvetica) | `lib/pdf/pageNumbers.ts` |
| `pdf-watermark` | pdf-lib (`drawText`, built-in Helvetica) | `lib/pdf/watermark.ts` |
| `fill-pdf-form` | pdf-lib (form API), pdfjs-dist (page view), `@cantoo/fontkit` + Noto Sans (embedded font) | `lib/pdf/forms/*`, `lib/pdf/viewer/*`, `lib/pdf/fonts/fontService.ts`; UI `tools/FillPdfForm.tsx`, `tools/pdfedit/*` |
| `edit-pdf` | pdf-lib, pdfjs-dist, fontkit, Noto Sans | `lib/pdf/annotate/*` (model, reducer, export), `lib/pdf/geometry/*`, `lib/pdf/annotate/match/*` (text-style picker); UI `tools/EditPdf.tsx`, `tools/pdfedit/*` |
| `sign-pdf` | Same editor as `edit-pdf`, with a drawn or typed signature | `tools/SignPdf.tsx`, `tools/pdfedit/SignatureDialog.tsx` |

Build-time assets for these tools: `frontend/scripts/copy-pdfjs-assets.mjs` copies the pdf.js worker, cmaps, standard
fonts and wasm into `dist/pdfjs/` so nothing is fetched from a CDN; `frontend/scripts/copy-fonts.mjs` copies the Noto Sans
WOFF files from `@fontsource/noto-sans` (a dev-only package) into `dist/fonts/noto-sans/`, verified by SHA-256 against
`frontend/scripts/font-manifest.json` (`npm run check:fonts`).

## 4. Image tools (12, all browser-only)

There is **no image library**. Decoding, resizing and encoding use the browser (`createImageBitmap`, Canvas 2D,
`canvas.toBlob`) in `lib/image/canvas.ts` and `lib/image/process.ts`.

| Tool id | Libraries | Where |
| --- | --- | --- |
| `compress-image`, `resize-image`, `crop-image`, `convert-image`, `rotate-flip-image`, `watermark-image` | Browser Canvas; `fflate` for batch ZIP | `lib/image/process.ts`, `canvas.ts`, `watermark.ts`, `orient.ts` |
| `remove-image-metadata` | In-repo byte-level parser for JPEG, PNG and WebP (no re-encode) | `lib/image/metadata.ts` (360 lines) |
| `exif-viewer` | In-repo EXIF reader | `lib/image/exif.ts` (294 lines) |
| `favicon-maker` | Canvas, in-repo ICO writer | `lib/image/favicon.ts`, `lib/image/ico.ts` |
| `image-palette` | Canvas pixel sampling, in-repo palette code | `lib/image/palette.ts` |
| `image-to-base64` | In-repo data-URI code | `lib/image/dataUri.ts` |
| `svg-to-png` | Browser rasteriser plus in-repo safety checks | `lib/image/svg.ts` |

## 5. Spreadsheet and data tools (8, browser-only, in a Web Worker)

| Tool ids | Libraries | Where |
| --- | --- | --- |
| `xlsx-to-csv`, `csv-to-xlsx`, `merge-spreadsheets`, `split-spreadsheet`, `clean-spreadsheet`, `sort-filter-spreadsheet`, `compare-spreadsheets`, `remove-duplicates` | `read-excel-file` 9.3.26 (read; imported as `read-excel-file/universal-single-thread`), `write-excel-file` 4.1.1 (write; `write-excel-file/universal`), `fflate` (ZIP guard via `Unzip`; `xlsxWrite.ts` also imports `unzipSync` and `zipSync`, so it re-opens and re-zips the written file; I did not trace why), in-repo CSV code | `lib/data/xlsxRead.ts`, `xlsxWrite.ts`, `zipGuard.ts` (`Unzip` from fflate), `table.ts`, `tableOps.ts`, `dedupe.ts`, worker `lib/data/data.worker.ts` via `dataRunner.ts` (`runDataInWorker`) |

## 6. Developer and text tools (46, browser-only)

Third-party libraries here are few. Everything not listed with a library is in-repo code plus browser APIs.

| Tool id | Libraries | Where |
| --- | --- | --- |
| `hash-generator`, `file-checksum` | WebCrypto `crypto.subtle.digest` (SHA-1/256/384/512; MD5 is deliberately not offered) | `lib/dev/hash.ts`, `checksum.ts` |
| `hmac-generator` | WebCrypto | `lib/dev/hmac.ts` |
| `uuid-generator`, `password-generator` | `crypto.getRandomValues` | `lib/dev/uuid.ts`, `password.ts` |
| `json-formatter`, `json-to-csv`, `csv-to-json`, `csv-statistics` | In-repo parsers and writers | `lib/dev/json.ts`, `csv.ts`, `csvstats.ts` |
| `json-diff-patch`, `json-path-query` | In-repo (JSON patch and JSONPath) | `lib/dev/jsonpath.ts` |
| `text-diff` | In-repo Myers O(ND) diff | `lib/dev/diff.ts` (`myers`, `diffLines`) |
| `data-format-converter` (JSON, YAML, TOML, XML) | `yaml` 2.9.1, `smol-toml` 1.9.1; XML is in-repo | `lib/convert/formats.ts` (XML handling is in the same file; tests in `xml.test.ts`) |
| `markdown-preview` | `marked` 18.4.1 (parse), `dompurify` 3.5.1 (sanitise) | `lib/dev/markdown.ts` |
| `cron-explainer` | `cronstrue` 3.67.0 (English text), `cron-parser` 5.10.7 (next run times; brings `luxon`) | `lib/dev/cron.ts` (`explainCron`) |
| `qr-generator` | `qrcode-generator` 2.0.4 | `lib/qr/qr.ts` (`makeQr`, `toSvg`) |
| `qr-reader` | `jsqr` 1.4.0 | `lib/qr/qr.ts` |
| `timezone-converter`, `timestamp-converter`, `date-calculator` | `Intl.DateTimeFormat` | `lib/dev/timezone.ts`, `timestamp.ts` |
| `jwt-decoder` | In-repo (decode only, no signature verification) | `lib/dev/jwt.ts` |
| `regex-tester` | Native `RegExp` in a Web Worker with a timeout | `lib/text/regexRunner.ts`, `regex.worker.ts`, `regexCore.ts` |
| `color-converter` | In-repo (`culori` is used only to check results in a test) | `lib/dev/color.ts`, `color.test.ts` |
| Text and calculators (case, slug, lorem, Morse, Caesar, Roman, number-to-words, escape, line tools, word counter, hex/binary, units, loan, BMI, tip, discount, percentage, money, number base, Unicode inspector, HTML entities) | In-repo code | `lib/text/*`, `lib/dev/*` |

## 7. Platform (not tied to one tool)

| Concern | Libraries | Where |
| --- | --- | --- |
| UI | `react` 19.3.1, `react-dom` 19.3.1 | `src/main.tsx`; `react` imported in 110 files |
| Routing and code splitting | `react-router-dom` 7.18.7, `React.lazy` | `src/App.tsx` (routes `tools/:toolId`, `about`, `help`, `privacy`); `src/tools/index.ts` maps each tool id to a lazy import |
| Styling | Tailwind CSS 4.3.5 via `@tailwindcss/vite` (build-time) | `src/index.css`, `vite.config.ts` |
| API client | Plain `fetch`; types generated by `openapi-typescript` 7.13.0 | `src/api/client.ts`, `src/api/schema.d.ts` |
| Tool list | Generated from the Python registry | `backend/app/registry/registry.py` -> `backend/scripts/export_tools.py` -> `frontend/src/generated/tools.json` |
| SEO pages | In-repo build plugin | `frontend/scripts/seo.ts`, `vite.config.ts` (`seoPlugin`) |
| Favourites, recent tools, theme | `localStorage` (tool ids only) | `lib/site/saved.ts`, `theme.ts` |

## 8. How the libraries cooperate: three representative flows

**Merge PDF (browser).** The file input reads bytes. `lib/pdf/ops.ts` loads each file with `PDFDocument.load`, copies
pages with `copyPages` into a new document, and saves the bytes. The UI offers the result as a download. `pdfjs-dist`
is involved only if a preview is shown. No network request is made.

**Edit PDF with a custom font (browser).** `pdfjs-dist` renders each page to a canvas for the viewer and reports text runs
(used by the Match style picker). The user's edits are kept as an object model (`lib/pdf/annotate/model.ts`). On export,
`@cantoo/pdf-lib` loads the original, `@cantoo/fontkit` is registered so pdf-lib can subset and embed Noto Sans, and
`lib/pdf/annotate/export.ts` draws every object onto the page using the geometry module that accounts for `/Rotate`,
page-box offsets and `UserUnit`.

**Protect PDF (backend).** The browser posts `multipart/form-data` to the FastAPI route. `python-multipart` parses the small
form (`form.py`); the file is validated (size, extension, MIME, signature), written into a per-job directory, and the
password is passed to the `qpdf` binary through a restricted temporary file, not on the command line. qpdf writes the
AES-256 output, the service re-checks it with qpdf, returns it, and the job directory is deleted.

## 9. Observations about dependencies

- **`pypdf` serves exactly one runtime feature** (`optimize-pdf`, file `backend/app/tools/pdf/optimize.py`). The image
  already contains `qpdf`, which can also rewrite a PDF structurally. [Assessment] Replacing pypdf with qpdf would remove a
  Python dependency, but the output would change (different object-stream and compression behaviour), so the tool's tests
  and size claims would have to be re-measured. Benefit: one fewer package. Cost: a rewrite and re-measurement. It is a
  reasonable later cleanup, not an urgent one.
- **Two PDF libraries are not duplicates.** pdf.js cannot write PDFs; pdf-lib cannot render pages.
- **`culori` appears twice in the tree:** as a transitive dependency of pdf-lib (not imported by app code) and as a
  dev-only test oracle (`lib/dev/color.test.ts`).
- **Planned or not adopted:** OCR (PaddleOCR was listed as a candidate and deferred; nothing is installed), Pillow and
  pandas (not adopted; Pillow and openpyxl are used only as local test oracles and are not in any requirements file),
  PyMuPDF, Ghostscript and FFmpeg (excluded by policy in `CLAUDE.md`).
- **There is no database, ORM, authentication, task queue or external API call.** Those categories are therefore absent
  from these documents on purpose.
