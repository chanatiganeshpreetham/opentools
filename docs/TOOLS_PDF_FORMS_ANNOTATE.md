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

## Match text style (eyedropper) in Edit PDF

Added to Edit PDF and to the editor that Fill PDF form switches to for a PDF with no fields. No new dependency, nothing uploaded.

What it does: the "Match style" tool (key M) lets you click existing text on the page (or press "Pick from page text" and use the arrow keys, Enter to pick, Escape to cancel). The selected text box, or the next new text box, takes the size, bold, italic, colour and the closest font category of that text. Everything stays editable. A "Text style of page N" list (closed by default, nothing is read until it is opened) shows up to 8 distinct font/size/bold/italic combinations of the page, most text first, with a colour swatch and the hex value, each applied with one button. On a page with no text (a scan) a click on the page picks the pixel colour at that point.

What was checked against the installed pdfjs-dist 6.5.438:
- `getTextContent()` items carry `transform`, `width`, `height` and an internal `fontName` id (for example `g_d0_f1`); `styles[id]` has only `fontFamily` (`sans-serif`, `serif`, `monospace`), `ascent`, `descent`, `vertical`. There is no colour and no real font name there.
- The real font name and flags (`name`, `bold`, `italic`, `black`, `isMonospace`, `isSerifFont`) are on `page.commonObjs.get(id)` only after `page.getOperatorList()` has been read and only when `getDocument` is given `fontExtraProperties: true` (without it `name` is undefined). The viewer now passes that option; it does not change rendering. Embedded subset fonts report names such as `ABCDEF+NotoSans-Bold`; the prefix is stripped for display.
- Size is `hypot(transform[0], transform[1])` in user units times UserUnit, i.e. display units, which equal points on a UserUnit 1 page. The page rotation, CropBox and UserUnit go through the existing geometry module.

Colour method: option (b), sampling rendered pixels. The page region of the run is rendered at up to 4x (only that region, in a throw-away canvas), the background is the mode of the border ring, and the colour is the mode of the most distant ("core") pixels, not the single darkest. Option (a), reading fill operators from the operator list for a given run, would need glyph-by-glyph tracking of the text state and clip/transform stacks and was not implemented. The colour is always shown as an estimate. If no text-like pixels are found the colour is black and the UI says so. Known weak spot: strokes thinner than about 2 rendered pixels (very small light text) can come out lighter than the real colour (see measurements).

Font mapping: sans maps to Noto Sans (regular, bold, italic, bold italic), serif to the built-in Times, monospace to the built-in Courier. The UI shows the original font name read-only and says "Closest match to <name>"; it never claims the same font, because fonts inside PDFs are usually subsets that cannot be reused. Light, Thin and similar weights map to regular; Semibold, Black and Heavy map to bold. Line spacing and alignment are not detected and existing text is still not editable. Text outside Latin, Cyrillic, Greek and Vietnamese is still refused when typed.

Limits: at most 600 text runs per page are read, only for pages near the screen (or the one you pick from), the last 6 pages are cached, the style list holds 8 entries and renders at most 8 small regions one after another. Run buttons use the run's bounding box, so tapping tiny or rotated-diagonal text needs zoom. Colour is not part of the style grouping, so two runs with the same font and size but different colours share one list row (the colour shown is that of the longest run).

Measurements
- `fontName.test.ts`: 88 tests, 81 real-world names (subset prefixes, `Arial-BoldItalicMT`, `TimesNewPSMT`, `CourierNewPS-BoldMT`, `Calibri-Light`, `Helvetica-Oblique`, CM fonts, unknown ids).
- `colour.test.ts` on generated antialiased rasters (4x4 supersampling, 5 backgrounds, 9 text colours): strokes 2 px or thicker, worst per-channel error 0 of 255 over 300 rasters; strokes 1.2 to 2 px, worst 56 of 255 over 300 rasters (the edge pixels never reach full coverage; this is the known weak spot).
- `textRuns.test.ts` with pdf.js (Node build): 240 pages, 12 standard fonts, rotation 0/90/180/270, UserUnit 1 and 2: worst size error 0.0000 pt; bold, italic and category right on all 240; the run box contains the drawn baseline origin (pdf.js viewport conversion as oracle). Embedded Noto subsets (4 styles) read as sans with the right bold/italic.
- Playwright `e2e/match-style.spec.ts` (desktop and Pixel 7), 28 fixture pages through the real keyboard path (fonts, sizes 9 to 36 pt, 7 colours plus light-on-dark, rotations 0/90/180/270): worst size error 0 pt, worst per-channel colour error 1 of 255 (page rendered by pdf.js in Chromium). Click pick, Escape, style list, pixel pick on a page without text, download decoded with pdf.js (size 18 pt within 0.5), no console errors, no foreign origin, no request with a body, no horizontal scroll at 360 px.
- Contrast of the new UI (style list, picked-style panel, buttons), computed on rendered text: lowest 13.97 (light), 16.3 (dark).

Not verified: colour accuracy on pages with transparency groups, patterns, shadings or images behind the text beyond the light-on-dark fixture; CJK or vertical text (vertical runs are skipped); screen readers; Firefox and Safari; real touch devices.
