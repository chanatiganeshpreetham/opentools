# OpenTools: Gap analysis (Product Owner, 2026-12-12)

Baseline: 67 registered tools (pdf 15, image 10, developer 34 incl. text/calculators, data 8; `frontend/src/generated/tools.json`).
64 are browser-only, 3 use the backend (`optimize-pdf`, `protect-pdf`, `unlock-pdf`). No code or other docs were changed by this document.

## 0. Method, sources and honesty notes

- Competitor capability was read from public tool listings on 2026-12-12: Smallpdf (https://www.smallpdf.com/pdf-tools), PDF24
  (https://www.pdf24.org/en/), iLovePDF (search summary of https://www.ilovepdf.com/business and its "All PDF tools" page),
  CyberChef (https://github.com/gchq/CyberChef, Apache-2.0), Squoosh (https://github.com/GoogleChromeLabs/squoosh, Apache-2.0),
  it-tools (https://github.com/CorentinTh/it-tools, **GPL-3.0**; its tool list could not be fetched, so no claims about its catalogue).
- **Search demand was NOT measured.** No keyword-volume tool was available. "Demand" below is a qualitative judgement from how
  prominently competitors list a tool (Smallpdf lists OCR, Sign, Redact, Edit, Word/Excel/PPT conversion, Form Filler, Scanner,
  Flatten; PDF24 lists Edit, Sign, Redact, Compare, OCR, Extract images). Before committing to build order, the owner should check
  Google Search Console (once the site has data) or a keyword tool. Treat ranks as hypotheses.
- Licences marked **[verified]** were read on the project page or in `docs/PRODUCT_BACKLOG.md` section 4 (checked 2026-12-11).
  Licences marked **[to verify]** come from my general knowledge and MUST pass the CLAUDE.md section 6 gate (real LICENSE file,
  transitive tree, bundled binaries, pinned version) before any install. Sizes are "unmeasured" unless stated; bundle cost must be
  measured at the gate, never estimated in docs.
- Nothing here is legal advice. Patent questions (HEVC, H.264, MP3 decoders) are flagged for the owner, not resolved.

## 1. Coverage matrix (jobs to be done)

Legend: HAVE = shipped and in tools.json; PART = partly covered; MISSING = not present; NO = deliberately excluded (section 4).

### PDF
| Job | Status | Notes |
|-----|--------|-------|
| Merge, split (ranges, by size), rotate, delete, reorder, crop, extract text, metadata, page numbers, watermark, images to PDF, PDF to images, protect, unlock, structural optimize | HAVE | Reorder is by typed page order, no thumbnail organiser. |
| Visual page organiser (thumbnails, drag/drop, merge+reorder in one view) | MISSING | `src` has no PDF thumbnail grid (only image thumbnails). Typical expectation set by PDF24/Smallpdf "Organize". |
| Compress PDF (real size reduction) | PART | Optimize only restructures; images never recompressed (documented honestly). Biggest expectation gap: "compress PDF" is the flagship job on every competitor. |
| Sign PDF (draw/type/upload signature, place on page) | MISSING | Smallpdf, PDF24, iLovePDF all list it. |
| Fill PDF forms | MISSING | Smallpdf "PDF Form Filler". |
| Edit/annotate PDF (add text, shapes, highlight, draw, whiteout) | MISSING | Smallpdf "Edit", "PDF Annotator"; PDF24 "Edit PDF". |
| Redact PDF | MISSING | Smallpdf, PDF24, iLovePDF. High risk if done wrongly (see item 6). |
| OCR (scanned PDF/image to text or searchable PDF) | MISSING | Deferred by owner pending licence/corpus. |
| Flatten PDF (forms/annotations) | MISSING | Smallpdf. |
| Extract embedded images from PDF | MISSING | PDF24. |
| Compare two PDFs | MISSING | PDF24 "Compare PDFs". Text diff + extract-text exist separately; not combined. |
| Scan to PDF (camera/photo, deskew, B/W) | MISSING | Smallpdf "PDF Scanner". |
| Word/Excel/PowerPoint/HTML/EPUB to PDF | MISSING | Section 2 item 8 and section 4. |
| PDF to Word/Excel/PowerPoint | NO (faithful) | Text-only variants possible, see item 9. |
| PDF/A conversion | NO | Section 4. |
| Markdown/text/HTML to PDF | MISSING | Font decision needed for Unicode. |
| Overlay/stamp one PDF on another, Web-optimize (linearize) | MISSING | PDF24 lists both. Linearize is available in qpdf (already in the image): quick win via backend. |

### Images
| Job | Status | Notes |
|-----|--------|-------|
| Compress, resize, crop, convert (JPEG/PNG/WebP/GIF in; JPEG/PNG/WebP out), rotate/flip, watermark, EXIF view/strip, favicon/ICO, palette | HAVE | Encoders are the browser canvas encoders. |
| Better codecs: MozJPEG, AVIF, JPEG XL, optimised PNG (oxipng), quantised PNG | MISSING | Squoosh's core value. |
| HEIC/HEIF to JPG/PNG | MISSING | Licence/patent question, item 5. |
| BMP/TIFF/SVG/ICO input, SVG to PNG, image to Base64/data URI | MISSING | SVG to PNG and Base64 are quick wins. |
| Annotate/blur/pixelate region, add text/emoji, rounded corners, borders, collage, meme | MISSING | "Photopea-lite" class. |
| Animated GIF make/split/optimise | MISSING | |
| Background removal, upscaling | NO | Section 4. |
| Image to text (OCR) | MISSING | Item 1. |

### Developer, text, encoding
| Job | Status | Notes |
|-----|--------|-------|
| JSON format/validate/path/diff, CSV/JSON, YAML/XML/TOML convert, Base64, URL, HTML entities, JWT, hash, HMAC, UUID, password, regex, cron, timestamp, colour, diff, case, line tools, find/replace, word count, Markdown preview, QR make/read, unicode inspector, number base, checksum | HAVE | Strong core. |
| SQL / HTML / CSS / JS formatters and minifiers | MISSING | Heavily searched ("sql formatter", "css minifier"). |
| JSON Schema validate, JSON to TypeScript/Go types | MISSING | |
| Hex/binary/ASCII/Morse/ROT13/Caesar converters, text to binary | MISSING | Cheap, high-frequency. |
| AES/passphrase text encrypt-decrypt, bcrypt/scrypt/argon2 hash and verify, ULID/NanoID | MISSING | CyberChef-class. |
| Barcodes (Code128, EAN/UPC, Code39, DataMatrix, PDF417) generate and read | MISSING | QR only. |
| Lorem ipsum, slug, string escape/unescape, text sort/dedupe | PART | Line tools cover sort/dedupe; lorem/slug/escape missing. |
| CSS generators (gradient, shadow, flexbox), contrast checker, user-agent parser, HTTP status, MIME lookup, chmod, IP/subnet/CIDR calculator | MISSING | it-tools/10015-style utilities. |
| Recipe chaining (CyberChef-style multi-step) | MISSING | Differentiator but L effort. |

### Data and spreadsheets
| Job | Status | Notes |
|-----|--------|-------|
| XLSX<->CSV, merge, split, dedupe, clean, sort/filter, compare, CSV statistics | HAVE | |
| Lookup/join two sheets by key, pivot/group-by summary | MISSING | |
| CSV/XLSX viewer/editor grid, charts | MISSING | |
| JSON <-> XLSX | MISSING | JSON to CSV exists; XLSX leg missing. |
| .xls / .ods / password-protected .xlsx | MISSING (deferred) | No vetted permissive parser identified (backlog section 5). |

### Calculators and converters
| Job | Status | Notes |
|-----|--------|-------|
| Unit converter, percentage, date/age, loan | HAVE | |
| Scientific calculator, BMI, GST/VAT/discount/tip, time-zone converter/world clock, number to words, Roman numerals, random picker/dice, timer/stopwatch | MISSING | Low accuracy risk, high traffic class. |
| Currency converter | NO (as designed) | Needs live rates; section 4 / open decision D5. |
| Tax calculators | NO | Jurisdictional correctness unverifiable. |

### Business
| Job | Status | Notes |
|-----|--------|-------|
| Invoice/receipt/quote generator | MISSING | Blocked on font decision. |
| Letter/resume/certificate generators | NO | Section 4. |

### Audio / video
| Job | Status | Notes |
|-----|--------|-------|
| Convert, trim, compress, extract audio, video to GIF | MISSING | Deferred by CLAUDE.md (FFmpeg). Item 14 gives a non-FFmpeg route. |

### Platform and UX
| Job | Status | Notes |
|-----|--------|-------|
| Works offline / installable | PART | `manifest.webmanifest` exists; no service worker found in `src` or `public`. Offline would be a real privacy-first differentiator for the 64 browser tools. |
| Chain tools (send result of one tool into the next without re-uploading) | MISSING | Browser-memory handoff; strong differentiator vs upload sites. |
| Multi-language UI | MISSING | Not verified how much competitors gain; the large competitors are multi-language (assumption, not measured). |
| Batch "download all as ZIP" for every multi-output tool | PART | Present on some tools; audit for consistency. |

## 2. Top 25 missing features (ranked by judged user value x demand, then by feasibility)

Accuracy "oracle" means an independent implementation or labelled ground truth that is not our own code. Effort: S under 2 days, M about 3-8 days, L more than 8 days (relative sizing, not measured).

**1. OCR for images and scanned PDFs (extract text; later searchable PDF).**
- Why: top competitor feature (Smallpdf, PDF24, iLovePDF all list it); also the only way "extract text" works for scans, which the tool currently refuses with a message.
- Approach: tesseract.js 7.x (Apache-2.0 [verified, project page]) + tesseract.js-core (Apache-2.0, backlog) + Tesseract engine (Apache-2.0, Leptonica BSD-2 [verified, https://github.com/tesseract-ocr/tesseract]; more than 100 languages stated there). Runs in the browser in a Web Worker, wasm plus language files of unmeasured size per language. Language data from `tessdata_fast` carries an Apache-2.0 LICENSE per backlog reading; per-language files must still be checked.
- Licence traps: (a) default tesseract.js fetches language data from a CDN: must be self-hosted (`langPath`), CSP and "no third-party requests" rule; (b) install with `--ignore-scripts` (opencollective postinstall, per backlog); (c) a *searchable PDF* needs invisible text with an embedded font: pdf-lib standard fonts are WinAnsi only (https://github.com/Hopding/pdf-lib), so non-Latin scripts need an embedded font, i.e. the OFL decision (D2); (d) PaddleOCR (Apache-2.0 code) has separately-audited model weights: do not adopt without a weights review.
- Accuracy risk: HIGH and input-dependent. Never promise accuracy. Measure character and word error rate against a labelled corpus of at least 100 pages per language (backlog gate), stratified by DPI, noise, skew, font, language. Independent oracle: ground-truth text of synthetically rendered pages (known text) plus an independent engine run (command-line Tesseract) to catch wasm port divergence. Publish measured numbers or none.
- Effort: L. Backend not needed.

**2. Real PDF compression (image downsampling/recompression, optional).**
- Why: "compress PDF" is the best-known PDF job; `optimize-pdf` honestly says it never recompresses images, so most users will see small or no gain.
- Approach: (a) browser: enumerate image XObjects with pdf-lib (MIT), re-encode via canvas or jSquash MozJPEG (item 4) at a user-chosen quality/DPI cap; (b) backend qpdf (Apache-2.0, already in the image) for object streams/recompress-flate. Rasterising whole pages is explicitly rejected (kills text). Only measured on a corpus; never print percentages in UI copy that were not measured.
- Licence trap: do NOT use Ghostscript (AGPL-3.0 or commercial, https://github.com/ArtifexSoftware/ghostpdl); the standard "gs -dPDFSETTINGS" route is therefore off the table.
- Accuracy risk: MEDIUM: visual degradation, colour space/ICC and SMask (transparency) mishandling, JBIG2/JPX images skipped. Oracle: render every page of input and output with pdf.js and compare with SSIM/PSNR against thresholds; text extraction identical (pypdf as independent extractor); output opens in qpdf --check; measure size reduction on a committed corpus.
- Effort: M-L. Browser (images) or hybrid.

**3. Sign PDF (visual signature: draw, type, upload image; place, resize, multi-page).**
- Why: listed by Smallpdf, PDF24 and iLovePDF; extremely common office job.
- Approach: pdf.js render for placement UI plus pdf-lib (MIT [verified]) to draw the signature image; browser, no new dependency expected.
- Trap: must say plainly this is a visual signature, not a cryptographic or legally qualified e-signature. Do not use "digital signature" wording unless PKCS#7/PAdES is implemented (separate L feature; pyHanko is MIT [to verify] and would be backend; not recommended now).
- Accuracy risk: LOW-MEDIUM: coordinate transforms on rotated/offset-MediaBox pages (the project already has rotation-safe placement tests for page numbers). Oracle: pixel-region check on pdf.js render at all four rotations plus pypdf structural re-read.
- Effort: M.

**4. Better image codecs and optimiser (MozJPEG, oxipng, WebP, AVIF, JPEG XL).**
- Why: Squoosh is the reference; canvas encoders give noticeably less efficient output (claim not measured by us: measure it).
- Approach: jSquash packages (Apache-2.0 wrapper [verified, https://github.com/jamsinclair/jSquash]) wrapping MozJPEG, libavif, libjxl, oxipng, libwebp. Wasm in a worker; CSP already allows wasm-unsafe-eval; self-hosted wasm. Underlying licences: MozJPEG (IJG/BSD-style/zlib [to verify]), libavif BSD-2 [to verify], libjxl BSD-3 [to verify], oxipng MIT [to verify]; read each bundled wasm's notice.
- **Licence trap: PNG colour quantisation.** libimagequant/pngquant (what TinyPNG-style lossy PNG uses) is GPL-3.0-or-later with a commercial option as of its 4.x line [to verify]. Do not adopt. Use oxipng (lossless) and, if lossy PNG is wanted, an own or permissively licensed quantiser (e.g. an MIT median-cut/NeuQuant port [to verify]).
- Accuracy risk: LOW for lossless (pixel-identical decode check vs Pillow); for lossy, report SSIM and bytes on a corpus; "quality" numbers differ by encoder, so label them.
- Effort: M. Browser.

**5. HEIC/HEIF to JPG/PNG.**
- Why: iPhone photos are routinely rejected by forms and editors; "heic to jpg" is a well-known query class (not measured here).
- Approach options: (a) *native decode where available* (`createImageBitmap` on browsers that support HEIC; no dependency): partial coverage, honest "your browser cannot open HEIC" fallback; (b) libheif compiled to wasm.
- **Licence traps:** libheif is LGPL (https://github.com/strukturag/libheif [verified: LGPL, samples MIT]); its default HEVC decoder libde265 is LGPL-3.0 [to verify]; x265 (encoding) is GPL, which we do not need. LGPL in a client-side wasm bundle raises relinking/"replaceable library" questions and the HEVC patent-pool question is unresolved by this review. heic2any and libheif-js wrappers (MIT/LGPL [to verify]) bundle libheif. CLAUDE.md section 6 requires a deliberate decision: this is open decision D3. Option (a) alone is licence-free and a safe first step.
- Accuracy risk: LOW-MEDIUM (colour profile, orientation, HDR/depth, burst/live photos). Oracle: ImageMagick/Pillow with pillow-heif (dev-only) pixel comparison on iPhone-sample fixtures you create or license; EXIF orientation preserved.
- Effort: S (native only) / M (wasm).

**6. Redact PDF (safe version only).**
- Why: Smallpdf, PDF24, iLovePDF list it; people redact wrongly with black boxes, so a correct tool is high value.
- Approach: the only verifiable approach in the browser: user draws boxes, then affected pages are rasterised (pdf.js, MIT-licensed via Apache-2.0 [verified]) with the boxes burned in and rebuilt as image-only pages (optionally with the other pages untouched). No black-rectangle-over-live-text.
- Trap: loses selectable text on redacted pages (say so); metadata/XMP, attachments and bookmarks can still leak (strip them, verify).
- Accuracy risk: HIGH if mishandled (data leak). Oracle: extract text from output with pypdf and pdf.js and assert the redacted strings are absent from every stream (also raw-byte search on decompressed streams via qpdf --qdf); pixel assertion that the region is solid.
- Effort: M. Browser.

**7. Fill PDF forms (AcroForm) and flatten.**
- Why: Smallpdf "PDF Form Filler", "Flatten PDF".
- Approach: pdf-lib form API (MIT [verified: text fields, checkboxes, radios, dropdowns, option lists, flatten]) for AcroForm; pdf.js for display. XFA forms unsupported: detect and say so.
- Accuracy risk: MEDIUM (appearance streams, fonts for non-Latin input, calculated/JS fields not run). Oracle: pypdf `get_fields()` equals the entered values; flattened output has no widgets (pypdf) and renders the values (pdf.js pixel/text check).
- Effort: M.

**8. Word/Excel/PowerPoint to PDF.**
- Why: one of the most-searched conversion classes; all three competitors list it.
- Approach options: only LibreOffice headless (MPL-2.0 core with LGPL/other bundled components [to verify]) on the backend produces acceptable fidelity. There is no permissive browser engine of equivalent fidelity. Mammoth.js (BSD-2-Clause [verified], https://github.com/mwilliamson/mammoth.js) converts DOCX to semantic HTML only and ignores table borders and much styling, so it is not "Word to PDF".
- Traps: security (LibreOffice parses hostile OOXML/macros; needs jail, no network, per-job process limits, read-only FS), memory/CPU cost, image size; fonts (substitution changes layout; Microsoft fonts cannot be bundled). Backlog rejected it on those grounds.
- Accuracy risk: HIGH (layout drift). Independent oracle is hard because LibreOffice is the engine; use page count and text-extraction equality against the source's text (python-docx/openpyxl, dev-only) plus a human-reviewed visual golden set. Never claim "same as Word".
- Effort: L plus hardening. Owner decision D1. Do not start without it.

**9. PDF to Word / text-flow documents (text-only variant).**
- Why: extremely high demand class; faithful conversion is not achievable with permissive tools (backlog section 5).
- Approach: an honest "PDF to editable text (DOCX/RTF/Markdown), text and simple paragraphs only, no layout" using pdf.js text positions and a hand-written minimal DOCX writer via fflate (MIT, already installed). Clearly labelled; scanned PDFs route to OCR (item 1).
- Accuracy risk: MEDIUM (reading order, columns, hyphenation, RTL). Oracle: extracted text compared with pypdf and with pdftotext (Poppler is GPL: use as an external dev-only oracle, never shipped) on a corpus; report similarity (not "accuracy").
- Effort: M. Owner should confirm the framing (D4).

**10. Visual PDF organiser (thumbnails, drag to reorder/delete/rotate, combine several PDFs in one view).**
- Why: the expected UX in PDF24/Smallpdf "Organize"; current reorder needs typing page numbers, hurting casual users.
- Approach: pdf.js thumbnails (Apache-2.0 [verified]) plus existing pdf-lib operations; accessible keyboard reordering required. No new dependency.
- Accuracy risk: LOW; the operations are already oracle-tested. New risk is UI/memory (thumbnails of 1,000-page files; lazy render).
- Effort: M. Browser.

**11. Edit/annotate PDF (add text, highlight, shapes, freehand, whiteout, images).**
- Why: Smallpdf, PDF24 headline feature.
- Approach: pdf.js render + pdf-lib drawing. Non-Latin text needs an embedded font (D2). Does NOT edit existing text (state it).
- Trap: "whiteout" is not redaction (item 6). pdf.js editor (annotation layer) exists in its viewer but its API stability for embedding is [to verify].
- Accuracy risk: MEDIUM. Oracle: pixel/text checks per element; pypdf annotation read-back.
- Effort: L.

**12. SQL / HTML / CSS / JS formatters and minifiers.**
- Why: high-frequency developer searches; CyberChef/it-tools-class gap.
- Approach (candidates, all [to verify]): sql-formatter (MIT), js-beautify (MIT), CSS via csso or lightningcss (MIT/MPL-2.0 [to verify]), terser (BSD-2). Run in a worker with timeout. Watch CSP (no eval) and bundle size (terser/acorn are large; lazy-load).
- Accuracy risk: MEDIUM for minifiers (semantic change). Oracle: format/minify output re-parsed to an AST and compared (acorn/csstree), and a runtime equality test on a sample of real-world snippets; SQL formatting is cosmetic, but verify token-stream equality (normalised).
- Effort: M.

**13. Barcode generator and reader (Code128, EAN-13/UPC, Code39, DataMatrix, PDF417, ITF).**
- Why: "barcode generator" is a common query class; QR already exists so the UI shell is ready.
- Approach: bwip-js (MIT [to verify]) to generate; zxing-wasm (MIT wrapper around Apache-2.0 ZXing-C++ [verified in backlog]) to decode, with locally hosted wasm (library defaults to a CDN fetch). 
- Accuracy risk: LOW-MEDIUM. Oracle: round-trip decode with the independent ZXing decoder and GS1 check-digit tables (computed independently in Python), plus printed-scan test by hand on one device.
- Effort: M.

**14. Audio/video basics (trim, convert, extract audio, video to GIF, compress) without FFmpeg.**
- Why: "mp4 to mp3", "compress video" are huge query classes.
- Approach: the project defers FFmpeg (CLAUDE.md) and ffmpeg.wasm's wrapper is MIT but the bundled FFmpeg core build may be LGPL or GPL depending on enabled codecs (x264 is GPL; LAME is LGPL) [to verify; https://github.com/ffmpegwasm/ffmpeg.wasm did not state it]. Alternative with no codec redistribution: browser WebCodecs/MediaRecorder + a permissive muxer (mediabunny/mp4-muxer MPL/MIT [to verify]). Browser codec support varies (Safari/Firefox gaps [to verify]); heavy on RAM; large files unfeasible in-tab.
- Accuracy risk: MEDIUM (A/V sync, duration, container compatibility). Oracle: ffprobe duration/stream checks and PSNR/VMAF comparison (ffprobe/ffmpeg as dev-only oracle, not shipped).
- Effort: L. Owner decision D6.

**15. Scan to PDF (document scanner: perspective correction, B/W/greyscale enhance, multi-page).**
- Why: Smallpdf lists a PDF Scanner; mostly mobile traffic.
- Approach: own 4-point perspective + adaptive threshold in canvas/worker (no dependency), or OpenCV.js (Apache-2.0 [to verify], multi-MB wasm). Camera access via getUserMedia (local only; needs permission copy). Compose with images-to-PDF and OCR.
- Accuracy risk: MEDIUM (edge detection failure). Oracle: synthetic warped documents with known homography; compare to OpenCV (Python, dev-only) warp output via SSIM.
- Effort: M-L.

**16. Invoice/receipt/quote generator (and Unicode-capable generated PDFs).**
- Why: constant freelancer/small-business demand, and a good fit for "no account, nothing uploaded".
- Approach: pdf-lib + fonts. Helvetica/WinAnsi-only is possible but fails for many names (pdf-lib limitation, https://github.com/Hopding/pdf-lib). Embedding Noto Sans (OFL-1.1) requires @cantoo/fontkit (MIT, backlog). 
- Licence trap: OFL-1.1 is outside the current allowlist; backlog notes require the owner's explicit yes, plus OFL text in THIRD_PARTY_NOTICES (D2). Do not build tax logic.
- Accuracy risk: MEDIUM (money maths). Oracle: BigInt-cents / Python Decimal; text extraction of totals from output.
- Effort: M after D2.

**17. Compare two PDFs (text diff, optional page visual diff).**
- Why: PDF24 lists it. Low-effort differentiator using existing pieces.
- Approach: pdf.js text extraction + existing diff engine; visual diff via rendered pixel difference. No new dependency.
- Accuracy risk: LOW-MEDIUM (reading order). Oracle: documents differing by known edits.
- Effort: S-M.

**18. Crypto and encoding toolbox (hex/binary/ASCII/Morse/ROT13/Caesar, AES-GCM text encrypt/decrypt, bcrypt/scrypt/argon2, ULID/NanoID).**
- Why: CyberChef/it-tools class; cheap and frequent.
- Approach: Web Crypto for AES-GCM/PBKDF2 (no dependency; secure context needed); hash-wasm (MIT [to verify]) for argon2/bcrypt/scrypt, with wasm self-hosted.
- Accuracy risk: LOW with vectors. Oracle: RFC/NIST test vectors; Python `argon2-cffi`, `bcrypt`, `hashlib` (dev-only) cross-checks.
- Effort: S-M. Must carry clear "not a substitute for audited key management" text.

**19. Image annotate/blur/pixelate region, add text, round corners/borders, collage.**
- Why: "Photopea-lite" demand; blur-to-hide-info is a common privacy job (and fits the brand).
- Approach: canvas, no dependency. Blur is NOT safe redaction if low-radius: use pixelation with a minimum block size or solid fill, and say so.
- Accuracy risk: LOW; Oracle: pixel assertions (hidden region unrecoverable: assert the output region has quantised/solid values).
- Effort: M.

**20. Lookup/join sheets by key and pivot/group-by.**
- Why: "vlookup two excel files" and "pivot table online" are job-level queries; extends strongest data category.
- Approach: existing data worker + read-excel-file/write-excel-file (MIT, backlog) and existing CSV model; no new dependency.
- Accuracy risk: MEDIUM (type coercion, duplicate keys, case rules). Oracle: pandas `merge`/`pivot_table` on fixtures (dev-only).
- Effort: M.

**21. Offline/installable app and tool-to-tool handoff.**
- Why: privacy story: after first load the 64 browser tools could work with network disabled; no competitor with server uploads can claim it.
- Approach: service worker with a versioned precache (hand-written or Workbox, MIT [to verify]); must never cache backend responses or user files; update flow documented. Handoff: keep result Blob in memory and offer "Use result in...", no persistence.
- Risk: stale cache serving old tools; CSP/SW interplay. Verification: Playwright offline-mode run per browser tool.
- Effort: M.

**22. Time zone converter/world clock, scientific calculator, BMI/GST-VAT/discount/tip, number to words, Roman numerals.**
- Why: broad long-tail traffic, easy trust-building.
- Approach: Intl (zero dependency) for time zones; own expression parser or math.js (Apache-2.0 [to verify], big) for scientific; keep tax out (jurisdictional). Number to words per language is where errors live: English only first.
- Accuracy risk: LOW-MEDIUM. Oracle: Python `decimal`/`fractions`, `zoneinfo`/dateutil, `num2words` (LGPL-2.1: dev oracle only, never shipped) as in the existing percentage/date tools.
- Effort: S each, M together.

**23. SVG to PNG, image to Base64/data URI, BMP/TIFF/ICO input, animated GIF split/make.**
- Why: frequent small jobs, mostly one-click.
- Approach: SVG rendered only through `<img>` of a Blob URL (scripts never run; already the project's stance); Base64 via FileReader; GIF encode via gifenc (MIT [to verify]) or gif.js (MIT [to verify]); TIFF decode needs UTIF.js (MIT [to verify]).
- Accuracy risk: LOW. Oracle: Pillow decode of outputs.
- Effort: S-M.

**24. Extract images from PDF, flatten PDF, linearize ("Web optimize").**
- Why: PDF24 lists extract images and web optimize; Smallpdf lists Flatten.
- Approach: pdf.js operator list/pdf-lib for image extraction (only raw DCT and Flate images losslessly; others re-encoded: say so); qpdf `--linearize` on the existing backend path for web-optimize; flatten via pdf-lib form flatten and annotation baking.
- Accuracy risk: LOW-MEDIUM. Oracle: pypdf `page.images` and qpdf `--check`.
- Effort: S-M each.

**25. Multi-language UI and recipe chaining (CyberChef-style).**
- Why: reach beyond English; power users. Both are large and not first-order for "completeness".
- Approach: i18n via a small own catalogue (no dependency) and translated registry text; recipes as a worker pipeline over existing pure functions.
- Accuracy risk: LOW (i18n), MEDIUM (chaining; each step already oracle-tested).
- Effort: L each.

## 3. Licence traps summary (read before adopting anything)

| Item | Licence | Verdict |
|------|---------|---------|
| Ghostscript | AGPL-3.0 or commercial (https://github.com/ArtifexSoftware/ghostpdl) | Do not adopt (also CLAUDE.md). Also its `pcl/urwfonts` are under AFPL, which prohibits commercial use. |
| PyMuPDF/MuPDF | AGPL or commercial | Do not adopt (CLAUDE.md). |
| it-tools (source of ideas) | GPL-3.0 | Never copy code; ideas only, never ship its text/code. |
| libimagequant / pngquant | GPL-3.0-or-later, commercial option [to verify] | Avoid for lossy PNG; use oxipng or own quantiser. |
| libheif / libde265 / heic2any / libheif-js | LGPL (libheif verified), HEVC patent exposure unresolved | Owner decision D3. Native browser decode first. |
| x265, x264 (via FFmpeg builds) | GPL | Forbidden as bundled; FFmpeg deferred. LAME is LGPL. |
| Potrace (PNG to SVG) | GPL-2.0 [to verify] | Do not adopt. |
| LibreOffice (office to PDF) | MPL-2.0 core plus LGPL/other bundled parts [to verify] | Backend only, owner decision D1. |
| Poppler (pdftotext etc.) | GPL | Dev-time oracle executable only, never shipped. |
| Background-removal weights (e.g. BRIA RMBG-1.4/2.0 are non-commercial [to verify]), other model weights | Mixed; many NC or unclear | Do not adopt; each model must be audited (CLAUDE.md). |
| PaddleOCR weights | Code Apache-2.0, weights separately | Do not adopt without audit; tesseract.js route instead. |
| Fonts (Noto Sans etc.) | OFL-1.1 | Needs owner yes + notices (D2). |
| SheetJS from npm | stale, advisories | Already rejected (backlog). |
| axe-core | MPL-2.0 dev-only | Owner declined earlier; unchanged. |
| jszip | MIT OR GPL-3.0 | Not needed; fflate present. |
| OCR language data | per-file check | Verify every language file ships under Apache-2.0. |

## 4. Features to explicitly NOT build

1. **Faithful PDF to Word/Excel/PowerPoint:** no permissively licensed engine reproduces layout; selling it dishonestly breaks the "never claim unmeasured accuracy" rule. Offer the labelled text-only variant (item 9) only.
2. **Cryptographic/qualified e-signatures (PAdES) now:** needs certificates, trust lists, legal framing. Visual signing (item 3) only, with explicit wording.
3. **PDF/A conversion:** conformance is judged by validators (veraPDF is GPL/MPL dual [to verify]) and a wrong claim is worse than none.
4. **"Redaction" via black boxes over live text:** unsafe; only the rasterise-and-verify route (item 6).
5. **Background removal, AI upscaling, speech-to-text, AI chat/summarise/translate PDF** (Smallpdf lists AI tools): model-weight licences, accuracy unverifiable, hosted APIs forbidden by CLAUDE.md.
6. **Anything fetching a user URL** (webpage/HTML-from-URL to PDF, link checkers, screenshot): SSRF and third-party requests (backlog section 5).
7. **Live currency converter fed by a third-party API:** violates "no external services" unless rates are a server-side daily file (D5). Tax/payroll/legal-document generators: jurisdictional correctness unverifiable.
8. **Accounts, cloud storage, shareable links, analytics, ads:** violates product promise.
9. **Fax, e-mail sending, translation services:** needs third-party services.
10. **Pixel-perfect rendering claims** for any renderer (pdf.js/canvas differ across browsers).
11. **Copying competitor wording, layouts or the it-tools source (GPL).**

## 5. Quick wins (each under about one day; none needs a new dependency unless stated)

1. Text/number converters: text to hex/binary/ASCII/Morse, ROT13/Caesar, Roman numerals, number to words (English), slug generator, string escape/unescape, lorem ipsum (seeded).
2. Image to Base64/data URI and Base64 to image (the Base64 tool exists; add file/image paths).
3. SVG to PNG via `<img>` Blob (scripts never run).
4. Time zone converter / world clock via `Intl`.
5. BMI, discount, tip, VAT/GST-rate-given calculators (user enters the rate; no tax database), random number/dice/picker, countdown/stopwatch.
6. Compare two PDFs (text) by wiring existing `pdf-extract-text` to the existing diff.
7. PDF "Web optimize" (qpdf `--linearize`) as an option on the already shipped backend optimizer; verify with `qpdf --check` and `--show-linearization`.
8. Extract single page(s) as a labelled preset of Split PDF (search term "extract pages"), and rename/alias keywords in the registry so "compress", "sign", "OCR", "HEIC", "Word to PDF" searches land on an honest explanation page (what we do and do not do). Honest "not available, here is why" pages also help SEO and trust.
9. QR presets: vCard 3.0, `mailto`, `tel`, `geo` (already proposed in backlog) and a camera scan option for the QR reader (marked "skipped" in PROJECT_STATUS).
10. Native-decode HEIC where the browser supports it (no library; fall back to a clear message).
11. Service-worker precache for offline use of browser tools (could be S for a minimal version; verify with Playwright offline).
12. Download-all-as-ZIP consistency audit on every multi-output tool.
13. CSS tools without libraries: contrast checker (WCAG formula), gradient and box-shadow generators; HTTP status and MIME lookup (tables written by hand with sources).

## 6. Recommended build order (next three batches)

**Batch D: "Close the expectation gaps in PDF and images" (highest visible value, no licence decisions)**
1. Visual PDF organiser (item 10), Sign PDF (3), Fill and flatten forms (7).
2. Real PDF compress, browser image path with a measured corpus (2); honest copy update.
3. Image codecs via jSquash (4) with lossless oxipng and no libimagequant; native HEIC detect (quick win 10).
4. Quick wins 1-4, 6, 7, 8.
Gate: oracle tests per item; corpus measurements recorded; no unmeasured percentages.

**Batch E: "Privacy-first differentiators and developer breadth"**
1. Safe PDF redaction (6), Compare PDFs (17), Extract images/Linearize/Flatten (24).
2. Code formatters/minifiers (12), barcode generator/reader (13), crypto/encoding toolbox (18), calculators (22), image region blur/annotate (19).
3. Offline/PWA and tool handoff (21).
Gate: CSP unchanged (no unsafe-eval), wasm self-hosted, Playwright offline run.

**Batch F: "Hard, decision-dependent features"** (start only after the open decisions below)
1. OCR (1) with a labelled corpus first, then searchable PDF (needs D2).
2. Invoice generator and Unicode PDF output (16, needs D2); Edit PDF text/shapes (11).
3. Scan to PDF (15), Lookup/join and pivot (20), text-only PDF to DOCX (9).
4. If D1 approved: Office to PDF backend (8) as its own hardening project. If D6 approved: audio/video via WebCodecs (14).

## 7. Open decisions that truly need the owner

| ID | Decision | Why it cannot be defaulted | My recommendation |
|----|----------|----------------------------|-------------------|
| D1 | Allow a backend LibreOffice headless service for Word/Excel/PowerPoint to PDF? | Licence mix (MPL/LGPL components), sandboxing cost, hosting cost and fidelity limits. | Defer until batch F; if yes, isolate in its own non-root, no-network container with strict limits and publish fidelity caveats. |
| D2 | Add OFL-1.1 to the allowlist for font assets (Noto Sans) and bundle fonts? | CLAUDE.md requires a deliberate review; owner earlier chose "no fonts". Unlocks invoices, Unicode watermark/page numbers/annotations, searchable OCR PDF. | Yes for fonts only, with notices; one Latin plus one broad-coverage family, subset where possible. |
| D3 | HEIC via libheif wasm (LGPL; HEVC patent question)? | Legal exposure outside what this review can resolve. | Ship native-decode-only first; take wasm decision with a legal opinion. |
| D4 | Is a text-only "PDF to Word" acceptable under the product promise? | Users will compare against faithful converters. | Acceptable if titled "PDF to editable text (DOCX)" with a before/after example and limits. |
| D5 | Currency rates: allow a server-side daily rate file from a public source, or skip? | Breaks the "no external services" promise if done client-side; a server fetch needs source terms checking. | Skip for now. |
| D6 | Audio/video: WebCodecs route (browser codecs only, no FFmpeg)? | Browser support and RAM limits make it a partial product; patents sit with the user's browser. | Defer; revisit after batch E. |
| D7 | Reconsider axe-core (MPL-2.0, dev-only) now that more interactive tools (signing, organiser) are coming? | Owner declined earlier; drag/drop UIs are the highest a11y risk. | Revisit; otherwise a written manual keyboard/screen-reader script per interactive tool. |
| D8 | Measure demand before ranking: connect Search Console (privacy-friendly) or run a keyword study? | Ranks above are qualitative. | Use search-console data only (no on-site analytics, per promise). |

## 8. Uncertainty register (what this analysis did not verify)

- No search volumes. No competitor free-tier limits were verified (iLovePDF's free-plan restrictions came from a third-party listing).
- it-tools and Squoosh codec/tool details could not be fetched; claims about them are limited to licence statements shown.
- Licences marked [to verify] were not read from LICENSE files. File sizes, wasm sizes and performance are unmeasured everywhere.
- pdf.js annotation-editing API stability and pdf-lib maintenance activity are not established by the pages read (the pdf-lib page gave no maintenance statement; the repo already uses the @cantoo fork).
- Browser support statements (HEIC, WebCodecs) were not tested.
