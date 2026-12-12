# Fill PDF form, Edit PDF and Sign PDF

Registry ids: `fill-pdf-form`, `edit-pdf`, `sign-pdf` (a preset of Edit PDF that opens the signature dialog). Processing mode: browser. Nothing is uploaded or stored; no request carries file content (asserted in Playwright: no non-GET request, no third-party origin). Plan and decisions: `docs/PDF_FORMS_ANNOTATE_PLAN.md`.

## What they do
- Fill PDF form: reads the standard (AcroForm) fields, shows them on the page and in a list, writes the answers either as a still-fillable form (default) or flattened onto the page. Text (with max length, comb, multiline, password refused), checkbox, radio, combo, list box (multi-select), required flag, read-only respected. Scripts inside a form are never run (the page says so). Pure XFA forms are refused. A hybrid XFA form needs an explicit consent to remove the XFA layer. A digitally signed document needs consent because saving breaks the signature. A PDF with no fields switches to the editor. Encrypted files are refused with the existing pointer to Unlock PDF.
- Edit PDF: adds objects on top of pages. It does not edit existing text or pictures. Objects are flattened into the page content on download (no annotation objects in v1).
- Cover is not redaction: it hides content on screen and in print, but the text or picture underneath stays in the file and stays extractable (tested with pdf.js, and the UI says so before and after export).
- Signatures are pictures (drawn, typed in Noto Sans Italic, or uploaded PNG/JPEG), not certificate-based signatures. Saving one on the device is opt-in (off by default), stored only in this browser under `opentools.signature` (localStorage), capped at 200 KB, validated on read, deletable from the dialog.

## Limits
Same as other PDF tools (file size and 2,000 pages; existing `LIMITS`), plus: 2,000 added items, 20,000 freehand points, 200 undo steps, 25 megapixels per picture, 100 MB of pictures, 20,000 characters per text box, 5,000 form fields. Text: Latin, Latin-Ext, Cyrillic, Greek, Vietnamese in Noto Sans (SIL OFL-1.1, four styles, served from our own origin, loaded on demand) plus the built-in Helvetica, Times and Courier for Western text. Characters no font can write are reported by name and code point before anything is written.

## Accuracy statements (what was measured)
See the Status and measurements below. The geometry (display to user space for rotation 0/90/180/270, non-zero MediaBox origin, CropBox, UserUnit) is checked against pdf.js and PDFium.

## Measurements
- Geometry vs pdf.js: 2,000 random pages x 5 points plus 5,000 matrix cases, tolerance 1e-9.
- Text placement vs pdf.js text positions: 300 random geometries x rotations {0,30,45,90,180,270}, tolerance 0.02 display units, baseline angle within 0.01 degrees.
- PDFium marker oracle (`scripts/verify_annotate_pdfium.py`): 264 cases, 690 markers (142 on UserUnit != 1 pages; rotations 0:98, 90:82, 180:35, 270:49); worst centroid error 0.4996 px at 2 px/pt (tolerance 0.5), worst size error 1.0 px; boxes unchanged and original content streams intact.
- Forms oracle (`scripts/verify_forms_pypdf.py`): 160 scenarios, 1,939 fields checked (472 text, 64 checkbox, 102 radio, 259 choice, 1,042 untouched), 460 ink checks, 5 offset-BBox placements; all pass.
- Fonts: 28 Noto files, coverage equals each style's cmap union (fontTools oracle); text round trip for Latin, Cyrillic, Greek, Vietnamese.
- Hostile inputs (Vitest `hostile.test.ts`, forms tests, Playwright): non-PDF and empty bytes, corrupt picture, missing page/asset, NaN geometry, markup-looking text, 600-page document (export 291 ms in Node), pure XFA, hybrid XFA, signed, hostile field names, JavaScript form, corrupt file.
- Browser: Playwright `e2e/edit-pdf.spec.ts` and `e2e/fill-pdf-form.spec.ts`, desktop and Pixel 7 projects; keyboard-only flows, decoded downloads read by pdf.js and a second pdf-lib load, 360 px without horizontal scroll, controls at least 44 px, no console errors, no foreign origin, no request body, CSP run.
- Contrast (computed on rendered text nodes, 66 to 69 per page): lowest ratio 8.82 (light) and 7.57 (dark) for Edit PDF and Fill PDF form.
- Large file: a 300-page PDF opens in 1.3 s, 0 long tasks (>50 ms) during 12 scroll steps, at most 2 page bitmaps alive (301 page boxes), JS heap 18 to 19 MB.
- Bundle (gzip, static closure of route): Home 107,600 (unchanged budget 115,000), text tools unchanged; Fill PDF form shell 121,804 (budget 134,000), Edit PDF shell 111,781 (budget 123,000). Lazy chunks: editor 15.7 KB, Fill form body 6.5 KB, forms write 9.4 KB raw, fontkit and pdf-lib shared chunk 153 KB, pdf.js 132 KB. Fonts: 28 WOFF files + OFL.txt, 654,962 bytes, none fetched until text needs them.

## Known limitations
No editing of existing text; no annotation objects; no CJK, Arabic, Hebrew or Indic text; no XFA; encrypted files must be unlocked first; signing is a picture only; Acrobat, Preview, Firefox, Safari, iOS Safari and screen readers were not tested.
