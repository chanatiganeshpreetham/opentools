# Plan: "Fill PDF form" and "Edit PDF" (annotate and sign), with embedded Noto Sans

Author role: product owner and architect. Date: 2026-12-12. Status: PLAN ONLY. No code, no dependency, no font and no fixture was
added to the repository. Research downloads (npm tarballs, for measuring) went to a scratch folder outside the repo.

Authoritative inputs read: `CLAUDE.md`, `docs/GAP_ANALYSIS.md` (items 3, 7, 11, 16, D2), `docs/UX_AUDIT.md`, `docs/SITE_UX.md`,
`docs/TOOLS_PDF.md`, `docs/DEPENDENCIES.md`, `THIRD_PARTY_NOTICES.md`, `frontend/src/lib/pdf/*`, `frontend/src/tools/shared.tsx`,
`frontend/scripts/check-bundle-budget.mjs`, `frontend/nginx/nginx.conf` (CSP), the installed `@cantoo/pdf-lib` 2.11.1 and
`pdfjs-dist` 6.5.438 (types and built source in `node_modules`).

## 0. Reading guide and evidence labels

- **[verified: source]** read from a primary source in this session (URL or file given).
- **[read from code]** read in the installed library source in `frontend/node_modules`; behaviour not yet run. Every such claim is
  re-checked by a named test in milestone M0/M1 before anything is built on it.
- **[measured]** measured on real files in this session; the method is stated.
- **[unverified]** from memory or inference. Never used as a basis for a promise.
- Targets are labelled "target"; they are not measurements. No percentage or timing in this document is a result unless marked
  [measured].

**Sibling work.** The "Organize PDF pages" tool is being built by another agent. At the time of this research
(`git status` clean, HEAD fa59860) **no `organize.ts` or `OrganizePdf*.tsx` exists in the working tree**, so I could not read its
thumbnail code. The plan therefore (a) defines the page-rendering contract this work needs (section 5.3), (b) says "reuse the
organizer's thumbnail renderer if it has landed when M3 starts; do not fork it", and (c) forbids edits to its files. If it has not landed,
M3 owns `lib/pdf/viewer/pageRender.ts` and the organizer can adopt it later. The existing pattern to follow is
`lib/pdf/render.ts` (pdf.js `getDocument` with local `cmaps/standard_fonts/wasm/iccs`, canvas per page, `page.cleanup()`,
`canvas.width = 0` after use, `LIMITS.maxRenderPixels`).

---

## 1. PRODUCT

### 1.1 User stories
1. As someone with a fillable government or HR form, I type into the fields, tick boxes, pick from lists, and download the form filled
   in, without installing anything and without my data leaving the tab.
2. As someone with a flat (scanned or printed-to-PDF) form that has no fields, I type text on top of the lines and tick boxes by
   placing a mark, then download.
3. As someone who must return a contract, I draw, type or upload my signature, place it on the right page, resize it, and download.
4. As a student or reviewer, I highlight, underline and strike text, draw freehand marks, and add short comments as text boxes.
5. As a small-business user, I cover a wrong value with a white box and type the right one. (The tool must tell me the old value stays
   in the file; section 3.7.)
6. As a phone user, I do the same with touch or an Apple Pencil/stylus, and I can pinch to zoom.
7. As a keyboard-only or screen-reader user, I can complete a form entirely from the keyboard and place text/shapes/signature with
   keyboard and numeric fields (section 5.6).
8. As a privacy-minded user, I can see that nothing was uploaded, and that my signature was not stored unless I explicitly asked.
9. As a user who made a mistake, I can undo and redo any step, and "Start over" never loses the original file.

### 1.2 Tool split: recommendation
**Two tools that share one editor core, plus an optional thin third entry ("Sign PDF").**

| Option | For | Against | Verdict |
|---|---|---|---|
| A. One combined "Edit PDF" | One UI to build; fill + annotate in one session | Three different search intents (fill a form, sign, edit) land on one page; the toolbar is heavy for someone who only wants to fill fields; fields need exact, field-level behaviour (values, flags, appearance, flatten) that does not belong in a freeform editor | Rejected |
| **B. Two tools, one core (recommended)** | Matches how people search and how the registry/SEO work (one URL, title, description per job); "Fill" stays small and exact; "Edit" carries the object editor; the core (viewer, geometry, fonts, undo, a11y) is built once | Slightly more integration work; users who need both must hand off | **Recommended** |
| C. Three separate tools (Fill, Edit, Sign) with three UIs | Maximum SEO surface | Triples UI and test cost; "Sign" is just the Edit editor with the signature tool preselected | Rejected as separate builds; accepted as an alias (below) |

How people search (**qualitative, not measured**; `docs/GAP_ANALYSIS.md` section 0 notes that no keyword tool was available):
"fill pdf form", "fill out pdf", "sign pdf", "edit pdf", "add text to pdf", "highlight pdf", "write on pdf". Competitors list these as
separate tools: Smallpdf lists Edit, Sign and PDF Form Filler, PDF24 lists Edit and Sign (as read in GAP_ANALYSIS on 2026-12-12). We
follow the *job split* people already search for but do not copy competitor wording or layout.

**Honesty rule for the name.** "Edit PDF" is what people search, but this tool does NOT edit the existing text or images
(CLAUDE.md "do not claim"; GAP item 11 says the same). The description and the first line on the tool page say so. Owner decision D12.

**Hand-off between the two tools.** Both mount the same `EditorShell`, so the file is already loaded:
- Fill tool, PDF has **no fields** (very common: flat forms): show "This PDF has no fillable fields. Type on the page instead" and switch
  to annotate mode **in place**, without re-choosing the file. This is the single most important flow; most "fill pdf" users hold flat PDFs.
- Edit tool, PDF **has fields**: banner "This PDF has fillable fields. Fill them with Fill PDF form so the answers are stored in the
  fields". The Edit tool never modifies existing fields.
- After download, the shared "Next step" block (`components/NextStep.tsx`, `lib/related.ts`) suggests the other tool. A one-shot in-memory
  hand-off of the result bytes (cleared on use, never persisted) is an optional M8 item; the platform has no hand-off yet
  (GAP "chain tools").

### 1.3 Registry entries (single source: `backend/app/registry/registry.py`, regenerate `frontend/src/generated/tools.json`)

| id | Name | Description (registry; page meta must stay under 160 chars, title under 60) | Keywords (lowercase, unique) | Mode |
|---|---|---|---|---|
| `fill-pdf-form` | Fill PDF form | "Type into the fields of a fillable PDF form, tick boxes and choose from lists, then download it still fillable or flattened. Your file is never uploaded." | fill pdf, pdf form, fillable form, form filler, fill out pdf, complete pdf form, flatten pdf, acroform, checkbox, fill and sign | browser |
| `edit-pdf` | Edit PDF | "Add text, images, shapes, highlights, drawings and your signature on top of a PDF page. It does not change the existing text underneath. Your file is never uploaded." | edit pdf, annotate pdf, add text to pdf, write on pdf, type on pdf, highlight pdf, draw on pdf, sign pdf, signature, whiteout, markup, add image to pdf | browser |
| `sign-pdf` (optional, D1) | Sign PDF | "Draw, type or upload your signature and place it on a PDF. This is a picture of your signature, not a certificate-based digital signature." | sign pdf, esign, signature, sign document, add signature to pdf, initials | browser |

`sign-pdf` renders the same component as `edit-pdf` with `preset="sign"` (signature dialog opens first, other tools collapsed). It
carries its own description and honest "visual signature" copy. If the owner considers a preset page a doorway page, drop it; nothing
else depends on it.

Page titles follow the existing style, for example "Fill PDF form online, free, no sign-up | OpenTools".
`docs_ref` = a new `docs/TOOLS_PDF_FORMS_ANNOTATE.md`, written at M8. Processing: `browser` for both. No backend route.

### 1.4 Placement on Home and in the catalogue
- Group: PDF (registry category `pdf`); no change to `catalog.ts`.
- `POPULAR_ORDER.pdf` (`lib/curation.ts`): place `fill-pdf-form` and `edit-pdf` right after `split-pdf` so both appear in the PDF section's
  top 8 on Home.
- "Common jobs" strip (10 editorial tiles): propose replacing `resize-image` and `convert-image` (both are reachable through the Images
  category) with `fill-pdf-form` ("Fill PDF form") and `edit-pdf` ("Edit / sign PDF"). Editorial, not usage data; owner decides (D11).
- Related links (`lib/related.ts`, 3 to 4 each, tests require existing ids and no self-links):
  - `fill-pdf-form`: `edit-pdf`, `protect-pdf`, `optimize-pdf`, `pdf-metadata`
  - `edit-pdf`: `fill-pdf-form`, `pdf-watermark`, `pdf-page-numbers`, `protect-pdf`
  - add `edit-pdf` or `fill-pdf-form` to the related lists of `merge-pdf`, `pdf-watermark`, `protect-pdf`, `pdf-page-numbers`, `optimize-pdf`
    (replace the weakest entry; keep 3-4).
  - once the organizer's id is known, link it from `edit-pdf`.
- `docs/GAP_ANALYSIS.md` items 3 (Sign), 7 (Fill), 11 (Edit) and the matrix rows are updated at M8, not now.

---

## 2. FILL FORMS

### 2.1 What `@cantoo/pdf-lib` 2.11.1 can and cannot do
Source: installed package `frontend/node_modules/@cantoo/pdf-lib` (MIT, `LICENSE.md`; `cjs/api/form/*.d.ts`, `*.js`). Upstream
pdf-lib 1.17.1 is unmaintained (docs/DEPENDENCIES.md); this fork is already the project's dependency.

| Capability | Finding |
|---|---|
| Enumerate fields | `form.getFields()`, `getField(name)`, typed getters. Field kinds: `PDFTextField`, `PDFCheckBox`, `PDFRadioGroup`, `PDFDropdown`, `PDFOptionList`, `PDFButton`, `PDFSignature`. [read from code] |
| Text | `setText`, `getText`, `setMaxLength`, `setAlignment`, `setFontSize`, `isMultiline`, `isCombed` (comb), `isPassword`, `isFileSelector`, `isRichFormatted`, `isScrollable`, `isSpellChecked`. `setText` throws if text exceeds `/MaxLen`. [read from code] |
| Checkbox / radio | `check()/uncheck()/isChecked()`; radio `select(option)/getSelected()/getOptions()`. The on-state name comes from the widget's `/AP /N` keys, not an assumed "Yes". Must be proven with fixtures whose on-state is `On`, `1`, `Yes` or a custom export value (test T-F7). [read from code; to run] |
| Dropdown / option list | `select`, `getSelected`, `getOptions`, `isEditable` (combo with free text), `isMultiselect`. How `getOptions()` treats `[export, display]` pairs in `/Opt` is not established: test T-F8. |
| Buttons | Listed (`PDFButton`); `setImage` exists for image buttons. Push-button actions (submit, URI, JavaScript) are not executed by pdf-lib, and we must not execute them. |
| Signature fields | `PDFSignature` is enumerated; `getSignatureFields()` / `getXFASignatures()` exist. pdf-lib cannot sign cryptographically. |
| Appearance streams | `updateFieldAppearances(font?)` regenerates APs only for fields that `needsAppearancesUpdate()` (no AP, or marked dirty by `setText`/`select`). **The supplied font replaces the font in the field's `/DA`** (the provider rewrites the default appearance via `updateDefaultAppearance`). Default font is Helvetica (WinAnsi), so any character outside WinAnsi makes `setText` + update throw. Passing an embedded Noto Sans lifts that limit. `PDFDocument.save()` calls `updateFieldAppearances` automatically if `getForm()` was called. [read from code: `appearances.js`, `PDFForm.js`] |
| `/NeedAppearances` | **Not referenced anywhere in pdf-lib** (grep over `cjs/`). It neither sets nor clears the flag. We must read and decide ourselves (section 2.7). [read from code] |
| `/DA`, `/DR`, auto font size | DA font size 0 (auto) is handled by the layout code (largest size that fits). Fields whose DA names a font missing from `/DR` can still get an AP because the supplied font is used. Needs fixtures T-F10. [read from code; to run] |
| Flatten | `form.flatten()` updates appearances, draws each widget's normal-appearance XObject onto the page and removes the field. **Weaknesses seen in code:** (1) it places the XObject with a plain `translate(rect.x, rect.y)`; it does not apply the spec's appearance-to-rectangle mapping (BBox and `/Matrix` to `/Rect`), so APs from other producers with an offset BBox, a size different from the rect, or a `/Matrix` can land wrongly; (2) per-widget errors are caught and only `console.error`ed, so a widget with no usable AP is silently dropped; (3) it does not look at the widget flags (Hidden, NoView, Print). [read from code: `PDFForm.js flattenWidgetOntoPage`, `flatten`] **Plan: write our own flatten (section 2.8) and use pdf-lib only to read and to produce APs; confirm weakness (1) with fixture T-F12 in M0 before committing to this.** |
| Field name collisions | `getFieldMaybe(name)` returns the first match by fully qualified name; two distinct fields with the same name (invalid but seen in the wild) are indistinguishable by name. Our model keys by the field's object reference, never by name. |
| Read-only | `isReadOnly()` reads `/Ff` bit 1; pdf-lib does not stop you writing to a read-only field. We refuse in the UI and in the writer. |
| JavaScript | `getJavaScriptActions()` / `getAction()` expose the JS of a field as text; pdf-lib never runs it. Calculations (`/AA /C`, `/CO`), formatting (`AFNumber_Format`, `AFDate_FormatEx`) and validation (`/V`) scripts are therefore **not executed by this tool**. |
| XFA | `form.hasXFA()` (just `/XFA` in the AcroForm dictionary), `deleteXFA()`. Also `PDFDocument.load(..., { preserveXFA })` and XFA script helpers (`xfa.js`). The README states pdf-lib does not create, modify or read XFA fields. [read from code, README] |
| Encrypted | `PDFDocument.load` throws `EncryptedPDFError`; the project's `loadPdf` turns it into "use Unlock PDF". `ignoreEncryption: true` exists but would read ciphertext as content; do not use. |
| Page content append | `page.getContentStream()` appends a new content stream **without wrapping existing ones in `q`/`Q`**. An existing page that leaves an unbalanced `q` or a changed CTM changes where our additions land. `page.node.wrapContentStreams(start, end)` exists (used by pdf-lib's own `translateContent`) and is the fix (section 3.5). |

### 2.2 What pdf.js 6.5.438 gives us (Apache-2.0, `pdfjs-dist/package.json`)
- Page render to canvas. `annotationMode: AnnotationMode.ENABLE_FORMS` draws page content and non-form annotations but leaves widgets for an
  HTML layer (types: `api.d.ts` render parameters). Use it in Fill mode so our inputs are not drawn twice. Use `ENABLE` in Edit mode so
  existing fields/markup appear as they will print.
- `page.view` (CropBox intersect MediaBox, falling back to MediaBox when empty), `page.rotate` (normalised to 0/90/180/270, non-multiples
  of 90 become 0), `page.userUnit` (default 1), `page.getViewport({scale, rotation})` with `transform`, `convertToViewportPoint`,
  `convertToPdfPoint` (`build/pdf.worker.mjs` `get view/rotate/userUnit`; `build/pdf.mjs` `PageViewport`: `scale *= userUnit`).
  [read from code]
- `page.getAnnotations()` returns widget data: `fieldType` (`Tx`, `Btn`, `Ch`, `Sig`), `fieldName`, `fieldValue`, `defaultFieldValue`,
  `fieldFlags`, `readOnly`, `required`, `hidden`, `maxLen`, `multiLine`, `comb`, `textAlignment`, `options`, `defaultAppearanceData`,
  `actions`, `alternativeText` (`/TU`), `rect`, annotation id. `doc.getFieldObjects()`, `doc.hasJSActions()`,
  `doc.getCalculationOrderIds()`, `doc.isPureXfa`, `doc.getSignatures()`. [read from code and types]
- It has its own HTML `AnnotationLayer`, an annotation editor (ink, free text, stamp, highlight, signature under
  `types/src/display/editor`) and `saveDocument()`; it also ships a scripting sandbox (`build/pdf.sandbox*.mjs`).
  **We do not adopt these** (D-arch-1): the editor/annotation layer is coupled to `PDFViewer` DOM/CSS and its own state and
  undo model, cannot guarantee our font and accessibility requirements, and we need one export path (pdf-lib) whose output we test with
  independent oracles. The scripting sandbox is never loaded (section 7). A 1-day spike in M0 compares pdf.js `saveDocument()` output with
  ours for a filled form; if it is clearly more faithful for fields, the owner may revisit.

### 2.3 UI layer we build ourselves
pdf.js draws pixels; everything interactive is ours.

1. **Field list from pdf.js** (`getAnnotations`, filter `subtype === 'Widget'`), joined to pdf-lib refs at export time by object number and
   generation (pdf.js id like `12R`, pdf-lib `PDFRef` `12 0 R`). Join proven in M0 spike S3; if it fails for some structures, fall back to
   (page index, rect, field name) with an explicit "could not map N fields" warning.
2. **Overlay inputs** are real `<input>`, `<textarea>`, `<select>`, `<input type=checkbox|radio>` elements in an absolutely positioned layer
   above the canvas. They are DOM elements with labels, so focus, selection, autofill suppression, IME and screen readers work natively.
3. **Position maths** use the single geometry module of section 3.5: widget `/Rect` (user space; normalise corners first) maps to a display
   rectangle through `userToDisplay`, then CSS px = display units times `zoom`. This handles `/Rotate`, MediaBox origin, CropBox and
   UserUnit in one place. It is **not** done by ad hoc CSS rotation.
4. **Widgets whose own text direction is rotated** (widget `/MK /R` combined with page `/Rotate` giving a net rotation other than 0): v1 does
   not edit them in place; the field is highlighted and edited through a small labelled dialog (single input) and the page shows the
   value. Honest limitation, listed in the tool page.
5. **Font and size in the input** follow the field `/DA` size (auto size 0 uses a fit rule); family is "Noto Sans, Helvetica, Arial, sans-serif"
   so what you see matches the font we embed when needed. On coarse pointers the input is replaced by a docked single-line editor above the
   keyboard (16 CSS px minimum, label, Previous/Next) because iOS Safari zooms into inputs below 16 px [unverified, test on a real
   iPhone/iPad].
6. **Tab order.** PDF `/Tabs` (R, C, S) is not exposed by pdf.js `getAnnotations` [unverified]. We use reading order (display y band, then x)
   per page, then page order. A "Fields" side list gives jump-to, required marker and filled state, plus "Next empty required field".
7. **Comb and `/MaxLen`**: `maxLength` on the input; comb is drawn as equal cells in the overlay (display only); export uses pdf-lib comb
   layout (`layoutCombedText`).
8. **Kinds we do not edit in v1**, each shown disabled with a reason: password fields (the value must not be saved per the PDF spec
   [unverified, ISO 32000]), file-select fields, rich-text-formatted values (`/RV` ignored: plain value is written and the tool says
   so), push buttons (their actions are never executed; "submit" buttons are explained), digital-signature fields (see 2.9).
9. **Hidden / NoView widgets** are not shown; **read-only** shown disabled; **required** marked with text "required" and a programmatic
   `aria-required`, never colour alone.

### 2.4 Value model, validation, undo
- Pure reducer (like the organizer will have): `state = { fields: Record<fieldKey, FieldValue>, touched, history }`. `fieldKey` is
  `"<objNum>-<gen>"`. Widgets of one field share one value (kids of a radio group or a text field shown in several places mirror). Undo/redo
  history stores (fieldKey, before, after); typing is coalesced per field per focus session.
- Validation is advisory and local: `/MaxLen`, required-but-empty (warn at export, do not block), option membership for non-editable
  dropdowns, characters not covered by the font stack (section 4.7, shown at the field as soon as typed; export refuses to write a glyph
  that does not exist).
- Calculated fields: shown with "calculated by the form's own script; this tool does not run scripts" when `/AA /C` or `/CO` is present.
  Format hints (`AFDate`, `AFNumber` in the JS text) are detected by string match only, never executed, and displayed as "expects date
  like ...".

### 2.5 XFA, hybrid, encrypted, signed: detection and honest messages

| Situation | Detection | Behaviour and message |
|---|---|---|
| Pure/dynamic XFA (page content is "please wait/upgrade your viewer", no widgets) | `/XFA` present and zero widgets, or pdf.js `isPureXfa` | Refuse. "This form uses XFA, an Adobe format that browsers cannot fill. Open it in Adobe Acrobat Reader, or ask the issuer for a standard PDF." |
| Hybrid (static XFA with real AcroForm widgets) | `/XFA` present and widgets present | Viewers prefer XFA, so filling only AcroForm values would show stale/blank data in Acrobat. Offer: "Fill using the standard fields (the XFA layer will be removed from your copy)" with a required confirm checkbox, then `form.deleteXFA()`. If declined, stop. Output fidelity with Acrobat cannot be tested by us (no Acrobat); say so in the docs. Owner D9. |
| Encrypted | `loadPdf` error code `encrypted` | Existing message pointing to Unlock PDF (that tool uploads to the server; the message says so). Owner-password-only forms are also refused (existing policy). |
| Already digitally signed | `getSignatures()` non-empty or `/Sig` field with `/V` | Warn before editing: "Saving changes breaks this document's digital signature." Full rewrite, not an incremental update. Proceed only after confirm. (`forIncrementalUpdate` exists in pdf-lib options; not evaluated.) |
| No fields | zero widgets | Switch to annotate mode in place (1.2). |
| Too many fields | > cap (configurable, proposed 5,000; target) | Render overlays only for pages near the viewport; list in the side panel is virtualised. Hard refuse only above the cap with a message. |
| Document-level JavaScript or OpenAction JS present | `hasJSActions`, catalog `/Names /JavaScript`, `/OpenAction` | Never run. Keep-fillable export leaves them in place; the result note says "this PDF contains scripts, which were not run and not changed". Flatten removes field scripts with the fields. |

### 2.6 Export modes
Radio at the end, **no hidden default** in the UI copy; the preselected one is a decision (D2; recommendation: **Keep fillable**):
- **Keep fillable.** Write values with pdf-lib, regenerate APs only for fields we changed (font: Noto Sans when any non-WinAnsi char or
  when the field's DA font is unusable, otherwise Helvetica), keep everything else byte-for-byte as pdf-lib re-serialises it. Rationale:
  recipients often extract field data.
- **Flatten.** Our own flatten (2.8). Irreversible in the output; the original is untouched. Say "keep the original; flattened copies
  cannot be edited".
- After either: show page count and size, the number of fields filled, empty required fields, and any fields we could not write.

### 2.7 `/NeedAppearances`
Read it. After we generate an AP for every widget that needs one, we leave the flag as found unless the form had no APs at all, in which
case we also set it to true so that viewers regenerate with their own font (mixed risk: Acrobat then prompts to save on close, and a viewer
regenerating with the DA font can fail to show non-Latin text). The exact rule is settled by T-F13 on pdf.js and PDFium; Acrobat/Preview/
Foxit cannot be tested here and are listed as manual checks.

### 2.8 Own flatten (algorithm, to be verified)
For every widget that is visible (not Hidden, not NoView) with a normal appearance stream: choose the state stream (checkbox/radio use
`/AS`, falling back to `Off`), compute the PDF-spec mapping of the AP BBox, transformed by its `/Matrix`, onto the widget `/Rect` (the
spec's "algorithm" for appearance streams, ISO 32000-1 12.5.5 [unverified wording]), emit
`q <A> cm /FlatWidgetN Do Q` inside our isolated content, then remove the widget and the field tree entry, `/AcroForm /Fields`, and
`/NeedAppearances`. A widget with no usable AP is **not** silently dropped: we generate one (pdf-lib provider) or list it as "not
flattened" and keep the user informed. Verified by T-F12/T-F14: pdf.js render of (filled, unflattened, `AnnotationMode.ENABLE`) versus
(flattened) must match within tolerance (section 6.5), and PDFium via pypdfium2 renders both with form drawing enabled.

### 2.9 Signature fields inside forms
Show "Signature field. Add a picture of your signature" which opens the same signature dialog as Edit PDF and places the image on the
page **at the field's rectangle** as ordinary page content. The empty `/Sig` field stays (or is removed in flatten). Copy: "This is a
visual signature. It is not a certificate-based digital signature."

### 2.10 Failure modes and the words we use
| Failure | Message (plain language) |
|---|---|
| Not a PDF / damaged | existing `This file is not a readable PDF. It may be damaged.` |
| Truncated (no `startxref`) | existing "looks incomplete" message |
| Field value uses a character the font lacks | "Field "X": the character ✓ (U+2713) cannot be written in this form's font. Replace it, or use Edit PDF to place a mark." (never write a blank box) |
| Text longer than `/MaxLen` | prevented by the input; at export "Field X is limited to N characters" |
| pdf-lib cannot write one field | "Could not write field X (reason). The rest of the form is unchanged." plus a list; never claim success |
| Widget/ref mapping failed | "We could not match N fields to the PDF's internal fields; they were left unchanged." |
| Flatten dropped nothing silently | enforced by test, not by message |
| Form needs scripts | see 2.4 |
| Memory (canvas or file too large) | existing `too_large` style: "This page would need N megapixels..." with the lower zoom suggestion |

---

## 3. EDIT PDF (annotate and sign)

### 3.1 Object model (pure data, serialisable, no DOM)
All geometry is in **display units** `pu` on the displayed (rotated) page, origin top-left, y down: 1 pu = one PDF user-space unit times
`/UserUnit` (so 1 pu is 1/72 inch for the normal UserUnit 1). Storing display units keeps objects stable when the user zooms and keeps all
page-rotation maths in one module (3.5).

```
PageObject = { id, page, z, kind, cx, cy, w, h, rotationDeg /*clockwise on screen*/, opacity, locked? } & kind-specific:
 text      { runs: string, fontKey, sizePu, bold, italic, color, align, lineHeight, wrapWidthPu|auto, background? }
 image     { assetId, preserveAspect }                       // bytes live in an asset store, not in state
 rect/ellipse { stroke, strokeWidth, fill|none, dash }
 line/arrow   { x1,y1,x2,y2 in object-local coordinates, head }  // arrow head drawn as a filled path
 ink       { strokes: [[x,y]...], color, width, smoothing }   // freehand and drawn signature
 highlight { rects[], color, blend: 'Multiply' } ; underline/strike { rects[], color, width }
 signature { source: 'draw'|'type'|'upload', strokes|text|assetId, color }
 whiteout  { fill white or user colour, no stroke }           // see 3.7
```
State = `{ pages: Record<pageIndex, PageObject[]>, assets, selection, tool, zoom }` plus `past/future` stacks of immutable states
(structural sharing). Binary assets (images, uploaded signatures) are kept in an `Map<assetId, {bytes, mime, w, h}>` outside the history so
that undo does not copy megabytes.

### 3.2 Interaction model
- **Tools** (toolbar buttons with text labels and shortcuts): Select `V`, Text `T`, Image `I`, Rectangle `R`, Ellipse `E`, Line `L`,
  Arrow `A`, Draw `D`, Highlight `H`, Underline `U`, Strikethrough `S`, Signature `G`, Whiteout `W`. Esc returns to Select.
- **Select/move/resize/rotate.** Pointer Events. Eight handles plus a rotate handle; visible handle 12 px with a 44 px hit area (the
  site's 44 px target rule). Shift keeps aspect, Alt resizes from centre, rotation snaps to 15 degree steps with Shift.
- **Snapping** (toggle, default on): page edges and centre lines, other objects' edges and centres, within 6 screen px; guide lines are
  drawn and announced politely ("snapped to page centre").
- **Keyboard equivalents for everything** (WCAG 2.2 SC 2.5.7 Dragging Movements [unverified URL: w3.org/WAI/WCAG22/Understanding/dragging-movements]):
  - Create: every tool has a button; Enter on the page region creates the object at the focus point or the page centre.
  - Select: Tab/Shift+Tab move through objects in z-order inside the page region; the "Objects on this page" list is the reliable route.
  - Move: arrows 1 pu, Shift+arrows 10 pu. Resize: Alt+arrows 1 pu, Alt+Shift+arrows 10 pu. Rotate: `[` and `]` 1 degree, Shift 15.
    z-order: PageUp/PageDown. Delete/Backspace deletes. Duplicate: Ctrl/Cmd+D. Copy/paste: Ctrl/Cmd+C/V (in-memory).
  - Numeric fields in the Properties panel for X, Y, width, height, rotation, size, opacity, colour (hex), stroke width.
  - Undo Ctrl/Cmd+Z, Redo Ctrl/Cmd+Shift+Z and Ctrl+Y; buttons with `aria-disabled`.
  - **Freehand drawing cannot be done from the keyboard.** Marking and signing remain possible by text, shapes, typed signature and
    uploaded signature. Stated openly in the accessibility notes.
- **Touch and stylus.** Pointer Events with `touch-action: none` only while a drawing tool is active or an object is being dragged; the page
  scroll container keeps `pan-x pan-y pinch-zoom`. `getCoalescedEvents()` for smooth ink where available. Pen pressure is ignored in v1
  (constant width). Palm rejection heuristic (ignore touch pointers while a pen is in range in Draw) [unverified, test on real devices].
- **Zoom.** Fit-width default, buttons and `+`/`-`/`0`, steps 50% to 300% (config). Overlay is a CSS-scaled "page space" so objects never
  re-layout on zoom; the canvas re-renders at the new scale (debounced) and old pixels stay until the new render finishes.
- **Multi-page.** Continuous vertical scroll, lazy page rendering, page thumbnails in a side strip (organizer thumbnail renderer if it
  exists), "Go to page" field, objects belong to one page, "Duplicate to all pages" for initials/stamps.
- **Highlight/underline/strike v1** are drag rectangles over the page, not text-aware. M-late option: snap to text line boxes from
  pdf.js `getTextContent()` item rectangles (heights are approximations; to be measured).

### 3.3 Export through pdf-lib
Operators used from `@cantoo/pdf-lib` exports (all present in `api/operators.d.ts`): `pushGraphicsState`, `popGraphicsState`,
`concatTransformationMatrix`, `setGraphicsState`, `moveTo`, `lineTo`, `appendBezierCurve`, `closePath`, `rectangle`, `stroke`, `fill`,
`fillAndStroke`, `clip`, `setLineWidth`, `setLineCap`, `setLineJoin`, `setDashPattern`, `setStrokingRgbColor`, `setFillingRgbColor`,
`beginText`, `endText`, `setFontAndSize`, `setTextMatrix`, `showText`, `drawObject`. Plus `page.node.newExtGState` / `newXObject` /
`newFontDictionary` and `doc.embedFont`, `embedPng`, `embedJpg`.

Design: **one matrix per page, objects drawn in display units.** For each page with objects:
1. Isolate existing content: `wrapContentStreams(q-stream, Q-stream)` so unbalanced `q` or a changed CTM in the original cannot move our
   additions (fixture T-A9).
2. Emit `q`, then `cm A` where **A maps display coordinates (y down, pu) to user space** (derived once in 3.5), then each object in z-order
   in display coordinates, then `Q`.
3. Objects: rectangles/ellipses (Bezier circle approximation, kappa 0.5522847498), lines, arrows (shaft plus filled head), ink as a
   single path with round caps and joins (smoothing via quadratic-to-cubic conversion), highlight with `ExtGState` `/BM /Multiply` and
   `/ca`, images via `Do` with a flipping matrix, text via `BT ... Tm ... Tj ET`, with `Tm` containing the y flip because the display
   frame is y down.
4. Text: layout is **ours** (section 3.4) so preview and export break lines identically; pdf-lib `widthOfTextAtSize` supplies advances.
   pdf-lib's own `drawText(maxWidth)` wrapping is not used.
5. Opacity via `ExtGState /ca /CA`; blend modes only `Normal` and `Multiply` in v1. pdf-lib exposes `BlendMode` (12 modes) but we use
   one that is widely supported; the enum is listed in `PDFPageOptions.d.ts`. Viewer support for Multiply is checked on pdf.js and PDFium.
6. `doc.save({ useObjectStreams: ... })`: keep the library default; the project already writes objects without object streams only in
   the metadata tool, for verification. Not needed here.

Why not `drawText/drawImage/drawSvgPath` per object: each needs its own page-rotation, origin and `UserUnit` conversion and pdf-lib's
rotation pivots differ per primitive (text and rectangles rotate about their origin, `drawSvgPath` flips y). One matrix removes that whole
class of error (the central accuracy risk, section 3.5).

### 3.4 Text layout, fonts and WYSIWYG
- Layout: greedy line breaking at spaces and after hyphens, forced break of words longer than the box, explicit `\n`, alignment
  left/centre/right, line height factor. Widths come from the embedded font via pdf-lib (`font.widthOfTextAtSize`, which lays out
  through fontkit) so the preview uses the same numbers as the export.
- Preview draws each computed line as SVG `<text>` with an explicit baseline (`y`) and `font-family 'Noto Sans'` loaded through the
  `FontFace` API from our own origin. Using an explicit baseline avoids CSS half-leading differences. While editing, a `<textarea>`
  overlays the box; on blur it switches back to SVG lines. Browser shaping versus fontkit shaping can differ in sub-pixel advances; the
  difference is measured in M5 (T-A12) and recorded, not assumed zero.
- Fonts offered: "Noto Sans" (embedded, default), plus the PDF standard fonts (Helvetica, Times, Courier) labelled "built-in, Latin
  (WinAnsi) only". A character the chosen font lacks is flagged live and export refuses it (section 4.7).

### 3.5 Coordinate transform (THE accuracy risk). Exact specification

Inputs per page, from pdf-lib low-level reads, cross-checked against pdf.js at export (they must agree or export stops with a clear message):
- `M` = MediaBox, normalised (x0 < x1, y0 < y1; pdf-lib `asRectangle()` already takes min/abs). `C` = CropBox, default `M`.
- `B = intersect(C, M)`; if the intersection is empty or has zero area, `B = M` (pdf.js `get view` does exactly this; pdf-lib's
  `getCropBox()` does **not** intersect, so we must).
- `R` = `/Rotate` read through the page tree (inheritable), normalised: if not a multiple of 90 then 0, else `((R % 360) + 360) % 360`
  (pdf.js `get rotate`; pdf-lib's `getRotation()` returns the raw value such as -90 or 450).
- `u` = `/UserUnit` if a positive number else 1 (pdf-lib has no support: nothing in `cjs/` references it; pdf.js `get userUnit`).
- `w = B.x1 - B.x0`, `h = B.y1 - B.y0` in user units. Displayed size in pu: `Dw = u*w, Dh = u*h` for R in {0,180}; swapped for {90,270}.

User space to display (y down, pu), with `px = x - B.x0`, `py = y - B.y0`:

| R | dx | dy |
|---|----|----|
| 0 | u*px | u*(h - py) |
| 90 | u*py | u*px |
| 180 | u*(w - px) | u*py |
| 270 | u*(h - py) | u*(w - px) |

Inverse (display to user), with `sx = dx/u`, `sy = dy/u`: R 0: `(x,y) = (B.x0 + sx, B.y0 + h - sy)`; R 90: `(B.x0 + sy, B.y0 + sx)`;
R 180: `(B.x0 + w - sx, B.y0 + sy)`; R 270: `(B.x0 + w - sy, B.y0 + h - sx)`. These agree with pdf.js `PageViewport.transform` for
rotations 0/90/180/270 (derived from its `rotateA..D` table, `build/pdf.mjs` lines 1099-1148) and with the existing, oracle-verified helper in
`frontend/scripts/verify_crop_pypdf.py` (`display()`), after converting its y-up display to y down. [derived; to be proven by T-G1..T-G4]

The page matrix `A` (display pu to user space), as the six numbers `a b c d e f` of `cm` (x' = a*dx + c*dy + e, y' = b*dx + d*dy + f):
R0 `[1/u 0 0 -1/u, B.x0, B.y1]`; R90 `[0 1/u 1/u 0, B.x0, B.y0]`; R180 `[-1/u 0 0 1/u, B.x1, B.y0]`; R270 `[0 -1/u -1/u 0, B.x1, B.y1]`.
(Check, R90: user x = B.x0 + dy/u, user y = B.y0 + dx/u, which is the inverse above.)

Objects need no other conversion because they are drawn inside `q cm A ... Q`:
- Object with centre `(cx,cy)`, size `(ow,oh)` and rotation `theta` (clockwise on screen): in the display frame use
  `cm [cos t, sin t, -sin t, cos t, cx, cy]` (y-down frame, so positive `t` is clockwise), then draw the object centred on the origin, then
  restore. Text and images add a local flip `[1 0 0 -1 ...]` because their native frame is y up.
- Font size in pu is used directly (inside `A`, 1 pu already equals `u` user units, so the printed size is right for UserUnit pages).
- Page-number-style text that must stay upright on a rotated page needs no special case: the display frame is the upright frame.
- Widget rectangles (fill tool): `rect` corners through the table, then min/max.

**How it is verified (all must pass before any tool using it ships):**
1. T-G1 differential: for 5,000 seeded random pages (negative and non-zero MediaBox origins, CropBox inside, partially outside, equal,
   disjoint-from and larger than MediaBox, boxes given in reverse corner order, R in {0,90,180,270,-90,450,45,missing}, UserUnit in
   {absent, 1, 0.5, 2, 10, 0, -1}), our `userToDisplay/displayToUser` equals pdf.js `PageViewport.convertToViewportPoint/convertToPdfPoint`
   at `scale = 1/u`... within 1e-9 (pdf.js built from the real library in Vitest, the same way `watermark.test.ts` loads
   `pdfjs-dist/legacy`).
2. T-G2 round trip: `displayToUser(userToDisplay(p))` equals `p` within 1e-9.
3. T-G3 independent engine (see 6.3): draw a 12x12 pu square of a unique colour at a random display position on a generated page; render
   with **PDFium (pypdfium2)** and with **pdf.js in Chromium**; the square's centroid in the render, converted back to display pu, equals
   the intended centre within 0.5 px at 2 px/pu, and the square's bbox size within 1 px. Run across the full rotation/box grid with
   at least 200 random cases per rotation. PDFium's own handling of UserUnit is [unverified]; if PDFium disagrees with pdf.js on UserUnit
   pages, UserUnit != 1 pages are refused with a message (decision D14) rather than shipped untested.
4. T-G4 structure: pypdf re-reads the output content streams and checks that `q`/`Q` are balanced and that the `cm` we emitted equals the
   expected matrix to 1e-6.
5. T-G5 hostile content: an input page whose own content ends with an unbalanced `q` and a `cm` scale; output marker still lands where
   intended (proves the wrap).
6. A runtime guard: at export, compare our `B/R/u` (pdf-lib) against pdf.js `page.view/rotate/userUnit` for every page that has
   objects; mismatch stops export ("We read this page's size differently than the viewer; nothing was changed").

### 3.6 Real annotation objects versus flattened content
| | Flattened page content (**recommended v1**) | Real PDF annotations |
|---|---|---|
| Looks the same everywhere (print, mobile preview, browsers, mail previews) | Yes | Depends on the viewer honouring `/AP`; some drop annotations when printing unless `/F` print flag set, some ignore unknown ones |
| Text of added text stays selectable/searchable | Yes (real glyphs with ToUnicode) | FreeText content is a string, appearance still needs an embedded font stream |
| Removable/editable later in another viewer | No | Yes |
| Implementation cost and risk | Low, one code path, fully testable | High: per-type `/AP` streams, `/QuadPoints` for highlights, FreeText font resources, `/Rotate` rules per type; pdf-lib does not generate annotation appearance streams |
| Fits "do not claim what you cannot test" | Yes | Needs per-viewer tests we cannot run (Acrobat, Preview, mobile) |

Recommendation: **flatten everything onto page content in v1**, tell the user ("added to the page like printing on it; the person who
opens it cannot move or delete it without a PDF editor"), and consider an opt-in "keep highlights, underline, strike and shapes as
removable annotations" in a later milestone only after pypdf, pdf.js and PDFium tests exist. Owner decision D3.

### 3.7 Whiteout is not redaction
The whiteout tool draws an opaque rectangle. It is **named "Cover" in the UI** with permanent helper text: "This hides what is under it on
screen and in print. The original text or picture is still inside the file and can be recovered. To remove sensitive information, use a
redaction tool." A test (T-A10) places whiteout over known text and shows that pypdf and pdf.js text extraction still return it, and that
the tool page says so. No "redact" word anywhere. (The GAP_ANALYSIS safe-redaction design is a separate, later tool.)

### 3.8 Signature
- **Modes:** draw (pointer, vector strokes), type (name in Noto Sans Italic in v1; handwriting-style OFL fonts would need a further font
  audit, D8), upload (PNG or JPEG; sniffed with the existing `lib/pdf/imageinfo.ts`, EXIF orientation via the existing
  `imagePrep.ts` approach; optional "make white transparent" via a canvas threshold we own).
- Drawn and typed signatures are stored and exported as **vectors** (paths/text), uploaded ones as images. Placement by dragging, keyboard
  or numeric fields like any object; "apply to all pages" for initials.
- **Storage default: never persisted.** Held in memory for the page session only. Optional checkbox "Remember this signature on this
  device", unchecked by default, with the sentence "Stored only in this browser. Never sent anywhere. Anyone using this browser profile
  could use it." and a visible **Delete saved signature** button, also listed on the Privacy page with the existing "clear local data".
  Storage: `localStorage` JSON (strokes, or typed name, or an uploaded image data URL capped at 200 KB; target) under `opentools.signature`.
  Private-browsing and storage-blocked cases degrade silently to "not saved" with a note. Owner D4.
- **Legal wording** (fixed text on both pages): "This adds a picture of your signature. It is not a certificate-based (digital) signature and
  has no timestamp or audit trail. Whether it is accepted depends on who receives it."

---

## 4. FONTS (Noto Sans approval, licence audit from primary sources)

The owner approved adding Noto Sans (SIL OFL-1.1) as an embedded font. This section audits what that approval means and what must ship.

### 4.1 Licence text and obligations (OFL 1.1)
Primary sources: official text https://openfontlicense.org/open-font-license-official-text/ (SIL OFL 1.1, 26 February 2007) and the FAQ
https://openfontlicense.org/ofl-faq/ (both fetched 2026-12-12). [verified: source]
1. The font software or its components may not be **sold by itself** (free here; we sell nothing).
2. Original or Modified Versions may be **bundled and redistributed with software**, provided each copy contains the copyright notice
   and the licence text (stand-alone file, header, or machine-readable metadata that the user can view).
3. No Modified Version may use a **Reserved Font Name** unless permission is given.
4. Authors' names may not be used to promote a Modified Version beyond acknowledgement.
5. The font software, modified or not, must be distributed entirely under the OFL; **"The requirement for fonts to remain under this
   license does not apply to any document created using the Font Software."**
Definitions: a Reserved Font Name is a name "specified as such after the copyright statement(s)"; a Modified Version is any derivative made
by adding, deleting or substituting components "or by changing formats".

### 4.2 Upstream, copyright, Reserved Font Name
- Repository: https://github.com/notofonts/latin-greek-cyrillic (Noto Sans lives here). Its `OFL.txt` begins
  "Copyright 2022 The Noto Project Authors (https://github.com/notofonts/latin-greek-cyrillic)" and **declares no Reserved Font Name**: no name
  follows the copyright line (`OFL.txt` read via https://raw.githubusercontent.com/notofonts/latin-greek-cyrillic/main/OFL.txt). [verified: source]
- Upstream release `NotoSans-v2.015` (published 2024-11-20, GitHub releases API; the zip is 117 MB and was not downloaded). The files we
  measured report "Version 2.015" in their name table, matching that release. [verified: source; match by version string only]
- Other families audited the same way (copyright lines, no RFN): Devanagari (`notofonts/devanagari`, 2022), Arabic (`notofonts/arabic`,
  2022), Hebrew (`notofonts/hebrew`, 2024), Thai (`notofonts/thai`, 2022), from the `LICENSE` file of each npm package. [measured: file read]

### 4.3 Distribution we would use
`@fontsource/noto-sans` **5.3.1**, licence field `OFL-1.1`, repository https://github.com/fontsource/font-files, 476 files, 7,217,625 bytes
unpacked (npm registry metadata, `npm view`, 2026-12-12). Contents: per-subset static files (`latin`, `latin-ext`, `cyrillic`,
`cyrillic-ext`, `greek`, `greek-ext`, `vietnamese`, plus others) in `.woff2` and `.woff`, weights 100-900, normal and italic, and a `LICENSE`
file that contains the copyright line and the full OFL text. [measured: tarball extracted in scratch]
Chosen over "committing TTFs from the 117 MB upstream zip" because it is reproducible, pinned and carries the licence file. Provenance
risk: the packager's subsetting/format conversion is not independently audited by us; mitigation is a committed manifest of SHA-256 hashes
and an optional dev-only glyph comparison against the upstream TTF with fontTools (T-FN6).

### 4.4 Is a subset or WOFF conversion a "Modified Version"? Does it matter?
Yes by definition (components deleted, format changed; FAQ 2.2 and 2.6: format change and subsetting are modification). **It does not
matter here** because no Reserved Font Name is declared, so condition 3 (naming) has nothing to bite on; the modified files stay under the
OFL (condition 5) and we ship the copyright and licence with them (condition 2). We still must not imply endorsement by the Noto Project
(condition 4). The family name "Noto Sans" may be kept. FAQ 2.7 (reserved-name webfonts) is not engaged. Not legal advice.

### 4.5 Embedding in generated PDFs: clearly allowed?
**Yes, on the evidence read.** (1) Licence condition 5, last sentence (text above). (2) FAQ 1.11-1.13: embedding in a document, "either in
full or a subset", is permitted and "does not change the license of the document itself". (3) FAQ 1.10: embedding is the one case where
the licence text need not travel with the embedded font. (4) **OS/2 `fsType` measured = 0** (Installable embedding; Microsoft OpenType
spec https://learn.microsoft.com/en-us/typography/opentype/spec/os2) in every measured file: Latin, Latin-ext, Cyrillic, Greek,
Vietnamese, Devanagari, Arabic (fontTools 4.68.0 reading the `.woff` files). So no embedding restriction bit (restricted, preview-print,
editable, no-subsetting, bitmap-only) is set. [measured] Residual: this is guidance from SIL's FAQ plus the licence's own sentence, not
legal advice; if the owner wants certainty a lawyer's opinion costs little. Our own PDFs written by `fontkit` subsets are not required to
carry the OFL text; we still keep the font's copyright in the PDF's visible "About" and notices.

### 4.6 What must ship, and the notice wording
Ship with the app: `public/fonts/noto-sans/OFL.txt` (the full licence, copied from the package `LICENSE`) next to the font files and
served from our own origin; `THIRD_PARTY_NOTICES.md` entry; the `DEPENDENCY_LICENSES/` text; a row in `docs/DEPENDENCIES.md`; the About
page's licence list (`src/lib/site`, whose unit test compares the list to package.json: extend it to the font set).

Proposed notice (`THIRD_PARTY_NOTICES.md`):
> **Noto Sans** (Latin, Latin Extended, Cyrillic, Cyrillic Extended, Greek, Greek Extended and Vietnamese subsets; version 2.015;
> regular, bold, italic, bold italic). Copyright 2022 The Noto Project Authors (https://github.com/notofonts/latin-greek-cyrillic).
> Licensed under the SIL Open Font License, Version 1.1 (full text in `/fonts/noto-sans/OFL.txt`). No Reserved Font Name is declared.
> Packaged as WOFF files by the npm package `@fontsource/noto-sans` 5.3.1 (subsetting and format conversion done upstream of this project).
> The fonts are served unchanged from this site and embedded as subsets in PDFs you create; per the OFL, documents created with the font are
> not themselves under the OFL.

Build gates: `frontend/scripts/check-licenses.mjs` walks production npm packages only (`npm ls --omit=dev`), so a **dev** dependency whose
files are copied into `public/` would be invisible to it. Add `scripts/check-font-assets.mjs`: verifies `font-manifest.json` (file names,
sizes, SHA-256, source package and version), that `OFL.txt` is present, that the notice text exists in `THIRD_PARTY_NOTICES.md`, and that
no font file exists in `dist` that is not in the manifest. The OFL allowlist entry is scoped to the font package ids, not global (D7).

### 4.7 Embedding mechanism, fontkit, coverage
- pdf-lib embeds custom fonts only with a registered fontkit: `pdfDoc.registerFontkit(fontkit)` then `embedFont(bytes, { subset: true,
  features })`. Source: `cjs/api/PDFDocument.js` (`assertFontkit`, `CustomFontSubsetEmbedder`) and the pdf-lib README. [read from code]
- **fontkit is not bundled in `@cantoo/pdf-lib`**: it appears only as a devDependency (`"@cantoo/fontkit": "^2.0.12"`), so we must add it.
  Package: `@cantoo/fontkit` **2.0.12**, licence MIT (npm metadata and `LICENSE`: "Copyright (c) 2014-present Devon Govett"), repository
  `cantoo-scribe/fontkit`, last modified 2026-09-11. Dependencies: `brotli` 1.3.2 (MIT, itself depends on `base64-js`, MIT per npm
  metadata), `dfa` 1.2.0 (MIT), `fflate` ^0.8.3 (MIT), `restructure` ^3.0.0 (3.0.2 MIT). All licences from `npm view`; LICENSE
  files of the transitive packages still to be read at the dependency gate (CLAUDE.md section 6), and `--ignore-scripts`.
- **Size** [measured]: `dist/browser-module.mjs` alone is 555,918 bytes raw, 128,496 gzip (our measurement of the tarball file;
  excludes `restructure`, `dfa`, `brotli`; whole package unpacked 12.5 MB mostly maps and variants). The real cost in our bundle must be
  measured with a Vite build in M0 (S2) and **must be a lazy chunk** loaded only when a font is first needed.
- fontkit reads TTF, OTF, WOFF, WOFF2, TTC, dfont (https://github.com/foliojs/fontkit README). WOFF is inflated with `fflate`
  (already in the app); WOFF2 pulls the `brotli` decoder. **Recommendation: use the `.woff` files for both the browser `FontFace` and the
  PDF embedder** (one fetch, no brotli in the bundle); cost is +35% bytes versus `.woff2` for the same glyphs (measured, 4.6).
- **Coverage oracle.** pdf-lib with a custom font emits `.notdef` for a missing character **silently** (the embedder only calls
  `font.layout`); only standard fonts throw. We therefore check every character before layout using fontkit
  (`font.hasGlyphForCodePoint`) and refuse or ask the user to change it. This gives the honest answer for U+2713/U+2714/U+2610-2612
  (check marks and ballot boxes), which are **absent** from Noto Sans (measured: not in the union of the 7 subsets). Checkbox ticks and
  crosses are therefore drawn as **vector paths**, never as font glyphs.
- Ligatures: pdf-lib maps text to glyphs through `font.layout(text, features)` and writes `ToUnicode` from glyph data; a ligature glyph
  may extract wrongly. Mitigation: pass `features: { liga: false }` (embedFont accepts `features`) and prove extraction (T-FN4).
- Normalise all user text to NFC before layout so Vietnamese and accented Latin use precomposed glyphs; combining-mark positioning (GPOS)
  is not written by pdf-lib (it writes glyph ids and advances only), see 4.9.

### 4.8 What to ship now versus on demand (measured, all from `@fontsource/noto-sans` 5.3.1 files)
Method: `os.path.getsize` of each file in the extracted tarball; glyph and code point counts via fontTools 4.68.0. [measured]

| Set (400 normal unless stated) | WOFF2 bytes | WOFF bytes | Notes |
|---|---|---|---|
| latin | 13,120 | 16,688 | 232 code points, 281 glyphs; covers Basic Latin, Latin-1, common punctuation, euro |
| latin-ext | 55,640 | 78,448 | 1,138 code points |
| cyrillic | 7,096 | 8,992 | 106 code points |
| cyrillic-ext | 22,220 | 28,684 | |
| greek | 7,888 | 9,916 | 125 code points |
| greek-ext | 4,872 | 6,432 | |
| vietnamese | 5,316 | 7,128 | |
| **All 7 subsets, regular** | **116,152** | **156,288** | union 2,237 code points |
| All 7 subsets, bold | 120,800 | 161,180 | same coverage |
| All 7 subsets, italic | 123,520 | 165,108 | |
| All 7 subsets, bold italic | 126,372 | 167,868 | |
| **All four styles, all 7 subsets** | **486,844** | **650,444** | upper bound for the Latin/Greek/Cyrillic/Vietnamese family |
| Minimum useful pair: latin regular + latin bold (WOFF) | | 33,644 | enough for English text boxes and typed signature (add latin italic: +17,496) |

Other scripts (measured WOFF2 / WOFF for the script's own file, regular; its Latin companions are separate files):
Devanagari 49,840 / 67,804; Arabic 48,840 / 79,084; Hebrew 7,068 / 8,952; Thai 9,112 / 11,316. **CJK:** `@fontsource/noto-sans-sc` 74,648,808
bytes unpacked in 1,905 files, `-jp` 84,039,780 in 2,319, `-kr` 51,581,146 in 2,319 (npm metadata): split into many unicode-range slices;
a complete single font file for pdf-lib was not measured. CJK is **not recommended** (D5).

Recommendation:
- **Ship now (v1), lazily from `/fonts/noto-sans/`, never in a JS chunk:** the seven Latin/Cyrillic/Greek/Vietnamese subsets in regular,
  bold, italic and bold italic, fetched on demand per style and subset. A first use that is English-only downloads latin regular
  (16,688 bytes WOFF) and, if bold is chosen, latin bold. Cyrillic/Greek/Vietnamese/Latin-ext files download only when a character needs
  them.
- **On demand from our own origin, later (after spike S2):** Devanagari, Hebrew, Thai, Bengali, Tamil and similar *only after* the
  shaping comparison passes. **Not in v1:** Arabic (needs bidi, 4.9), CJK, emoji, symbols (a `noto-sans-symbols` file exists at 1,679,261
  bytes unpacked; not needed because we draw ticks as vectors).
- Subsetting of the **output**: always `embedFont(..., { subset: true })`; only used glyphs enter the PDF.
- Why not variable fonts: fontkit's README speaks of "AAT variation glyphs", not OpenType variable fonts; static instances are what
  `pdf-lib` is known to embed. [unverified for variable]. We use static WOFFs.

### 4.9 Shaping and right-to-left: what will not render correctly
fontkit ships shapers (Arabic, Indic, Hangul, Hebrew, Myanmar, Thai, Universal, Default) and applies GSUB/GPOS in `font.layout()`
(README). But **pdf-lib's embedder writes only glyph ids and advance widths** (`CustomFontEmbedder.encodeText`/`widthOfTextAtSize`, read
from code): GPOS offsets (mark positioning, kerning is in advances only if the layout folds it into `advanceWidth`, which must be tested)
are not emitted. fontkit's README does not describe bidirectional ordering, so mixed left-to-right and right-to-left text is **not**
handled. Honest consequence: Latin, Greek, Cyrillic and precomposed Vietnamese are expected to render correctly; Devanagari and other
Indic scripts, Arabic, Hebrew, Thai (stacked marks) and anything needing mark placement or reordering are **unproven**; Arabic/Hebrew
runs would also lack bidi. They stay out of v1 and the UI says "This tool cannot write <script> text yet" rather than output wrong text.
Spike S2 compares fontkit's glyph run and advances against HarfBuzz (`uharfbuzz`, dev-only, licence to verify) for a Devanagari word list
and a Vietnamese list before any such script is enabled.

### 4.10 Font test plan
- T-FN1 coverage oracle: fontTools builds the union of cmaps of the shipped files (2,237 code points) into a JSON fixture; for every
  code point, fontkit's `hasGlyphForCodePoint` must agree; for a list of code points known absent (U+2713, emoji, CJK) fontkit must say
  absent and our UI/export must refuse.
- T-FN2 round trip: place all 2,237 characters (grouped, fixed lines) in an Edit PDF text box per style; export; pypdf extracts the text
  and equals the input after NFC; pdfium renders non-blank cells (each non-space glyph produces ink, no `.notdef` boxes: compare against the
  `.notdef` glyph's bitmap).
- T-FN3 embedded subset only: pdf-lib output has one font per used (style, subset) and the font stream sizes are small; no full font.
- T-FN4 ligature/`ToUnicode`: "office fi fl ffi" extracts correctly with `liga:false`; document the result if `liga:true` breaks.
- T-FN5 NFC: decomposed Vietnamese input renders identically to precomposed.
- T-FN6 provenance (dev-only): fontTools compares glyph outlines and metrics of the shipped Latin file with the upstream `NotoSans-v2.015`
  TTF for 100 sampled glyphs (the 117 MB zip is fetched only on a developer machine).
- T-FN7 CSP: the fonts load with the existing CSP (`default-src 'self'` covers fonts and `fetch`; no `font-src` directive; nginx.conf lines
  67 and 124) and `FontFace` from an ArrayBuffer is allowed [unverified; S4].
- T-FN8 file integrity: `check-font-assets.mjs` hashes.

---

## 5. ARCHITECTURE

### 5.1 Shared modules and file layout (new files only; nothing existing is edited except registry/related/curation/tools index/notices)
```
frontend/src/lib/pdf/geometry/pageGeometry.ts      B,R,u extraction (pdf-lib + pdf.js cross-check), userToDisplay, displayToUser, pageMatrix
frontend/src/lib/pdf/geometry/pageGeometry.test.ts T-G1..T-G5
frontend/src/lib/pdf/viewer/openForView.ts         pdf.js open (isEvalSupported:false, no scripting), single copy of bytes
frontend/src/lib/pdf/viewer/pageRender.ts          renderPage(doc, i, {scale,signal,annotationMode}), renderThumbnail (reuse organizer's if landed)
frontend/src/lib/pdf/viewer/pageCache.ts           visible +/-1 canvases, eviction, pixel cap
frontend/src/lib/pdf/forms/readForm.ts             widgets from pdf.js + XFA/JS/signature/encryption detection -> FormModel
frontend/src/lib/pdf/forms/fieldModel.ts           types, reducer actions, validation
frontend/src/lib/pdf/forms/writeForm.ts            values -> pdf-lib (+ APs), keep-fillable export
frontend/src/lib/pdf/forms/flatten.ts              own flatten (2.8)
frontend/src/lib/pdf/annotate/model.ts             PageObject types
frontend/src/lib/pdf/annotate/reducer.ts           pure reducer, undo/redo
frontend/src/lib/pdf/annotate/textLayout.ts        line breaking using font widths
frontend/src/lib/pdf/annotate/export.ts            ContentWriter + per-object drawing
frontend/src/lib/pdf/annotate/ink.ts               smoothing, simplification
frontend/src/lib/pdf/annotate/signatureStore.ts    opt-in local storage + delete
frontend/src/lib/pdf/fonts/fontCatalog.ts          (style x subset) -> file, hash, size, unicode-range
frontend/src/lib/pdf/fonts/fontLoader.ts           lazy fetch, FontFace registration, fontkit registration, cache
frontend/src/lib/pdf/fonts/coverage.ts             split text into runs per subset, report unsupported chars
frontend/src/tools/pdfedit/EditorShell.tsx         layout, page list, mode switch
frontend/src/tools/pdfedit/PageView.tsx, FieldOverlay.tsx, ObjectLayer.tsx, Toolbar.tsx, PropertiesPanel.tsx,
                           ObjectList.tsx, FieldList.tsx, SignatureDialog.tsx, LiveRegion.tsx, useKeyboard.ts
frontend/src/tools/FillPdfForm.tsx, EditPdf.tsx    thin entries registered in src/tools/index.ts via lazy()
frontend/scripts/copy-fonts.mjs, check-font-assets.mjs, font-manifest.json   (public/fonts/noto-sans is generated, git-ignored like public/pdfjs)
frontend/scripts/gen_forms_fixtures.py, gen_annotate_fixtures.py, verify_forms_pypdf.py, verify_annotate_pdfium.py
docs/TOOLS_PDF_FORMS_ANNOTATE.md (at M8)
```
Do not edit `frontend/src/lib/pdf/organize.ts`, `frontend/src/tools/OrganizePdf*.tsx`. Avoid editing `shared.tsx` (shared by every tool and
touched by the sibling); reuse its exports (`FileDropzone`, `useSinglePdf`, `useJob`, `ResultPanel`, `ErrorBox`, `Status`, `btn*`, `messageOf`)
as they are. If a needed change to `shared.tsx` appears, raise it with the lead first.

### 5.2 State model
Pure reducers, one for forms (`FormState`) and one for objects (`EditState`), both framework-free and unit-tested without a DOM.
React holds the state in `useReducer`; side effects (render, font load, export) are effects/handlers, never reducers. History: bounded
(proposed 200 steps; target), coalescing rules in the reducer tests. Selection and tool are UI state, not history.

### 5.3 Rendering pipeline and memory
1. File chosen -> size check (existing `LIMITS`), `looksComplete` check (as `loadPdf`) -> open with pdf.js **once**; keep the original
   `Uint8Array` once. (`pdfjsDoc.openPdfJs` does `data.slice()`, doubling memory; the new `openForView.ts` transfers a single copy to the
   worker and keeps no second copy in the main thread. pdf-lib parses at export time only, not while editing, in forms mode it parses once
   at load to read refs only if the S3 join needs it.)
2. Page list: sizes from `page.view/rotate/userUnit` (cheap, `getPage`), placeholders with the right aspect so scrolling does not jump
   (existing UX rule: no layout shift).
3. `IntersectionObserver` renders visible pages and one neighbour; canvas pixel cap `LIMITS.maxRenderPixels` (40,000,000) times the DPR
   clamp, with a lower cap on touch devices (to be measured; Safari canvas area limits [unverified]); canvases outside the window get
   `width = 0` and `page.cleanup()` (pattern from `render.ts`).
4. Zoom changes re-render the visible pages after 150 ms of calm; the overlay never waits.
5. Thumbnails: organizer's renderer if present, else `renderThumbnail` at a small longest edge, generated lazily and cancelled when scrolled
   away.
6. Memory: record peak JS heap and tab memory in M9 on 5, 20, 50 and 100 MB fixtures (Chromium CDP heap statistics from Playwright);
   until then no memory claim is made and the file cap is the existing 100 MB with a warning above 50 MB (target to be revisited).
7. Workers: export (pdf-lib + fontkit) starts on the main thread; if the Long Tasks threshold (50 ms per the W3C Long Tasks spec
   [unverified URL]) is exceeded for realistic fixtures in M9, move export to a module worker (`worker-src 'self' blob:` already allows
   it). pdf.js already renders in its own worker.

### 5.4 Bundle impact and budgets
`check-bundle-budget.mjs` measures entry plus the static import closure of a route chunk; dynamic imports are not counted. Rules:
- The tool chunks (`FillPdfForm`, `EditPdf`) statically contain only UI, reducers and geometry. `pdfjs-dist`, `@cantoo/pdf-lib` (already
  ~250 KB gzip per `shared.tsx` comment), `@cantoo/fontkit` and all fonts are **dynamic imports / static assets**, loaded on file pick or
  first font use. A test inspects the built chunk graph and fails if fontkit appears in any static closure.
- Add two routes to `ROUTES` in the budget script in M8: "Fill PDF form" and "Edit PDF". **Initial values are not guessed here:** measure
  with `--report` after M2/M4/M5 and set each budget to measured plus about 10%, as the script's header says. Hard design target: both
  tool chunks stay in the same class as "Compress image" (budget 134,000 gzip) plus the editor UI, because the heavy libraries are lazy.
- Fonts are assets, not JS. Add an asset budget in `check-font-assets.mjs`: total served font bytes at most the manifest total
  (v1 upper bound measured above: 650,444 WOFF bytes for all four styles of all seven subsets), and the first-use download for an
  English-only edit at most 2 font files (latin regular and, if used, bold). Numbers re-measured at M2.

### 5.5 Accessibility approach for an overlay editor
Not a canvas-only app: pdf.js canvas is a **picture**; everything operable is real DOM above it.
- Landmarks: toolbar (`role="toolbar"`, roving tabindex, arrow keys move between buttons, each with visible text or `aria-label`), page
  regions (`role="region"`, `aria-label="Page 3 of 12"`), side panels (Objects/Fields, Properties) as labelled regions.
- Focus order: toolbar -> page list -> current page's fields/objects -> properties -> primary actions (Download). Focus never leaves the
  page on state changes. After "Process another file" focus returns to the file picker (existing helper behaviour).
- Objects are focusable (`tabindex` managed, `role="group"`, `aria-roledescription` "text box"/"signature"/..., `aria-label` with kind and
  a truncated content preview, never raw HTML), and mirrored in the "Objects on this page" list.
- Announcements through two `aria-live="polite"` regions (state changes: "Moved text box to 120, 340", "Page 3: 4 fields, 1 required
  field empty"; throttled to avoid noise) and the existing `ErrorBox` (`role="alert"`) for failures.
- Alternatives to dragging: arrow keys and numeric fields (WCAG 2.5.7); alternatives to freehand: typed/uploaded signature.
- Text alternatives: the page raster is `aria-hidden`; a visually hidden description per page ("Page 3 contains 5 fields...") is generated
  from the model, never from untrusted PDF text strings beyond field names and `/TU` tooltips, which are inserted as text nodes.
- Contrast and targets: reuse the project tokens and `contrast.test.ts`; 44 px targets; focus ring; `prefers-reduced-motion`.
- No axe tooling (owner decision, GAP D7): a written manual script (keyboard-only fill of a 10-field form; keyboard placement of text,
  rectangle and typed signature; NVDA/VoiceOver pass) is a release-gate document in M9. Manual screen-reader results are **not** claimed
  until done.

### 5.6 Mobile approach
Single-column; toolbar becomes a bottom bar of 44 px buttons with a "More" sheet; Properties as a bottom sheet; fit-width zoom; on
`visualViewport` resize (keyboard open) scroll the active field into view; docked field editor for forms (2.3.5); drawing uses
Pointer Events with the touch rules in 3.2; no hover-only affordances; file picker uses the existing "Tap to choose" wording. Verified on
Playwright Pixel 7 emulation (existing `mobile` project) and manual real-device checks (iPhone/iPad, Android) listed as release-gate
manual steps because emulation does not reproduce iOS Safari zoom or Pencil.

---

## 6. ACCURACY AND TEST PLAN

"Accurate" is defined per feature; each has an independent oracle (not our own code reading its own output).

### 6.1 Definitions of accurate
| Feature | Accurate means |
|---|---|
| Form values | After export, pypdf `get_fields()` returns for every field the value we entered (strings exactly, NFC), for untouched fields the original value byte-equal, and the same field count and names. `/Ff`, `/DA` (except where we deliberately replace the font), `/Opt`, `/MaxLen` unchanged. |
| Checkbox/radio | pypdf `/V` and each kid's `/AS` equal an on-state key that exists in that widget's `/AP /N`; exactly one radio kid on; Off for the rest. |
| Appearance | pdf.js (`ENABLE`) and PDFium (forms drawn) both show ink for the entered text inside the widget rectangle (ink bbox contained in the rect, none outside it); the text itself is proven by pypdf values, not by OCR (test T-F5). |
| Flatten | pypdf finds zero widgets and no `/AcroForm /Fields`; page render of flattened output matches the render of (filled, not flattened) within the tolerance below on both engines. |
| Placement | Marker centroid within 0.5 px at 2 px/pu of the intended display position, across rotation/box grid (3.5 item 3). |
| Text | Extracted text equals typed text (NFC, line breaks as laid out); baseline origin within 0.5 px at 2 px/pu; every glyph in the embedded subset; no `.notdef`. |
| Shapes/ink | Colour-keyed bbox within 1 px; line width within 1 px; opacity: blended colour of a known backdrop equals the expected value within 2 of 255 per channel. |
| Highlight | Under multiply, text pixels remain dark and the page background becomes the highlight colour; pdf.js and PDFium agree on both. |
| Signature | Same placement rules; uploaded image decoded dimensions equal the source; PNG alpha preserved. |
| Document integrity | Output opens in pdf.js and pypdf strict, page count, page order, page boxes and `/Rotate` unchanged; bookmarks/metadata preserved because we load and re-save the same document rather than copy pages (the copy-based tools lose AcroForm/outlines, `docs/TOOLS_PDF.md` known limits). `qpdf --check` is run later on the real server (no `qpdf` on this machine); until then a gap is stated. |

### 6.2 Oracles
- **pypdf** (BSD-3, already a backend dependency; 7.0.1 installed locally): field names, values, flags, `/AP` state keys, widget presence,
  annotation lists, content-stream operator parse, text extraction, page boxes.
- **pdf.js** (Apache-2.0, 6.5.438): render in Chromium via Playwright (the existing `pdf-tools.spec.ts` pattern decodes the PNG and samples
  pixels) and `getTextContent`/`getAnnotations` in Vitest legacy build for geometry (as `watermark.test.ts`).
- **PDFium via pypdfium2 5.15.2**, dev-only, never shipped, not added to any requirements file. Licence checked 2026-12-12 on
  https://github.com/pypdfium2-team/pypdfium2: pypdfium2 is "Apache-2.0 or BSD-3-Clause"; PDFium is "BSD-style"; dependency licences ship
  in the wheel (`BUILD_LICENSES/`), which have **not** been read in full: do that when it is first installed in CI, per CLAUDE.md section 6
  (listed candidate "review package and bundled PDFium notices"). The local machine already has it (`pip list`). API names for form
  drawing (`init_forms`, render flags) to be confirmed at M1 [unverified].
- **qpdf --check**: on the real server image later (not available on this Windows machine). Never claimed until run.
- **Python fontTools 4.68.0** (installed; MIT per my knowledge, [unverified]) for cmap/fsType/outline oracles. **HarfBuzz** only in spike S2.
- **Pillow 13.0.0** (MIT-CMU, already listed in `docs/DEPENDENCIES.md`) for pixel measurements; no numpy dependency assumed.

### 6.3 Fixture corpus
Generated, committed (small), all ours: `frontend/scripts/gen_forms_fixtures.py` and `gen_annotate_fixtures.py`.
- **reportlab 5.1.0** (installed locally; PyPI page lists "BSD License", copyright ReportLab Inc., https://pypi.org/project/reportlab/;
  verified on the page): acts as a **dev-only** fixture generator, not shipped and not in requirements. Its AcroForm module creates text,
  checkbox, radio, choice fields; pdf-lib and raw pypdf object edits produce the pathological variants.
- Required variants (each a few KB): text single/multi-line/comb/maxlen/password/readonly/required; checkbox with on-states `Yes`, `On`, `1`, custom;
  radio groups (unison, no toggle off, kids with different exports); dropdown/combo editable/option list multi-select with `[export,display]`
  options; fields with inherited `/DA /Ff /V /Q` through a hierarchy; duplicate names; names with dots, quotes, `<script>`, RTL marks, 5,000
  characters; no `/AP`; `/NeedAppearances true`; DA font missing from `/DR`; DA size 0; widget `/MK /R` 90; Hidden/NoView/Print flags; AP with
  offset BBox and `/Matrix`; XFA hybrid (inject `/XFA` array) and XFA-only; encrypted (existing `encryptedPdf()` helper pattern); a signed field with `/V`;
  JavaScript actions; page boxes grid (MediaBox origin negative/non-zero, CropBox inside/outside/disjoint/reversed, `/Rotate` 0/90/180/270/-90/450/45,
  UserUnit 0.5/1/2); content that leaves unbalanced `q` and an altered CTM; very large MediaBox (14,400 pt); 1,000-page with fields on 3 pages.
- **Real-world candidates, NOT downloaded, NOT committed** (licences must be confirmed per file before any use):
  - `py-pdf/sample-files` (https://github.com/py-pdf/sample-files): README says every PDF is **CC-BY-SA-4.0** [verified: source]. ShareAlike
    makes committing derivatives into the MIT repo problematic, so use it only as an uncommitted local download in an ignored folder, with hashes
    recorded. Relevant folders: `010-pdflatex-forms`, `012-libreoffice-form`, `035-text-field-appearances`, `027-cropped-rotated-scaled`,
    `024-annotations`, `015-arabic`.
  - US federal government forms (for example IRS or USCIS forms): US federal works are generally not copyrighted (17 U.S.C. 105)
    [unverified, from memory]; many contain XFA or third-party fonts; confirm each file and never commit without confirming.
  - The pdf.js test corpus: repository is Apache-2.0 but many PDFs are fetched from third parties under unknown licences [unverified]; do not
    commit.
  - Forms we make ourselves with LibreOffice Writer (a tool we run, our output is ours) as a "real producer" sample.

### 6.4 Test groups (targets: 30-50 meaningful cases per tool, no padding; CLAUDE.md section 11)
- **Geometry** T-G1..G5 (3.5): about 10 test functions, thousands of seeded cases, seed printed on failure.
- **Forms** (Vitest + pypdf): T-F1 text values; F2 multiline/maxlen/comb; F3 password/readonly/hidden refused; F4 unicode (Cyrillic, Greek,
  Vietnamese, emoji refused); F5 appearance render (pdf.js + PDFium) inside rect; F6 untouched fields byte-equal; F7 checkbox/radio on-states; F8 dropdown
  `[export,display]`; F9 duplicate names and shared-value kids; F10 DA/DR edge cases; F11 XFA pure/hybrid/none; F12 flatten vs pdf-lib flatten on offset-BBox/`/Matrix`
  APs (decides whether own flatten is needed); F13 `/NeedAppearances` rule; F14 flatten completeness (no silent drop); F15 signed doc warning; F16 encrypted refusal; F17 JS
  present not executed (a field with `app.alert` JS must have no effect, observed through no network/DOM side effect); F18 field-count cap; F19 corrupt/truncated/empty;
  F20 reverse-order round trip (fill, export, reload in our tool, values read back).
- **Annotate** (Vitest + pdfium + pdf.js): T-A1 text placement on the grid; A2 wrapping equals layout engine; A3 rectangle/ellipse/line/arrow geometry; A4 ink path;
  A5 highlight multiply; A6 opacity; A7 image placement/alpha/dimensions; A8 signature draw/type/upload; A9 hostile content stream (q/CTM); A10 whiteout leaves text extractable;
  A11 rotation of objects 0..359 on all page rotations; A12 browser-vs-layout text width delta measured and recorded; A13 40-page document, objects on 10 pages, page order/count
  unchanged; A14 undo/redo reducer properties (undo(redo(s)) = s, history bounds); A15 asset store not duplicated in history; A16 nothing outside the page box is drawn unless
  the user placed it there (clipping rule).
- **Fonts** T-FN1..8 (4.10).
- **Playwright** (desktop and Pixel 7; real pdf.js worker): E1 fill a 10-field generated form by keyboard only and verify values by re-reading with pdf.js; E2 flat PDF "no fields" switch to
  annotate in place; E3 place text with the keyboard and numeric panel, download, re-open and sample pixels; E4 draw a signature with the pointer, place, download; E5 typed signature;
  E6 upload signature; E7 undo/redo through buttons and shortcuts; E8 rotated pages (90/270) place and verify; E9 corrupt file error text; E10 encrypted file message; E11 XFA refusal message;
  E12 no network requests during the whole session (assert `page.on('request')` shows no non-same-origin and no request carrying file bytes; fonts and wasm from same origin only);
  E13 the saved-signature opt-in: default not stored (localStorage empty), opted in stored, delete clears; E14 mobile touch drawing; E15 axe-free manual script items executed and recorded.
- **Bundle/licence gates**: budget script, `check-licenses.mjs`, new `check-font-assets.mjs`, SBOM regeneration, `DEPENDENCY_LICENSES` regeneration (`npm run licence-texts --check` in CI).

### 6.5 Tolerances and golden images
- Analytic maths (geometry module): 1e-9.
- Rendered markers (both engines): centroid 0.5 px, size 1 px at 2 px/pu. Antialiasing and engine differences make exact pixel equality
  meaningless, so **no pixel goldens for PDF content** unless produced by the same pinned engine and version.
- Flatten versus filled-unflattened render comparison: engine-internal comparison (same engine on both PDFs); the threshold is calibrated by
  running the identical comparison on a known-identical pair 10 times and on a known-different pair; initial threshold = 3x the largest observed
  difference on identical pairs; recorded in the test file. No value is promised before that calibration.
- UI screenshots (Playwright): used for layout regression only, `maxDiffPixelRatio` set from baseline variance the same way; none block
  accessibility checks.

---

## 7. SECURITY AND PRIVACY

Everything runs in the browser; no file bytes or field values are sent anywhere. The editor adds no network call beyond same-origin static assets
(pdf.js assets, fonts). A Playwright network assertion (E12) enforces it.
- **Untrusted PDFs.** Opened by pdf.js in its worker with `isEvalSupported: false` set explicitly (our `pdfjsDoc.ts` does not set it; the CSP
  already forbids `eval`, but the flag removes the font-eval path; pdf.js had a font-handling code-execution CVE in 2024 (CVE-2024-4367)
  [unverified, from memory; check https://github.com/mozilla/pdf.js/security/advisories]) and **pin and review pdfjs-dist on every update**. pdf-lib parses at export time. Never `eval`, `new Function`, dynamic import of
  names from the file, or HTML injection.
- **JavaScript in PDFs is never executed**: no `enableScripting`, never load `pdf.sandbox*.mjs`, never evaluate `/JS` strings; they are text
  at most (format hints by string match). Push-button actions (submit, launch, URI, import data) are inert; a link annotation click is not
  followed.
- **XSS from field names/values/options/tooltips.** Rendered only as React text nodes or controlled input `value` properties; never
  `dangerouslySetInnerHTML`; attribute values (`aria-label`, `title`) are strings set through React; names truncated for display (proposed 200
  chars) and control characters and bidi override characters (U+202A-202E, U+2066-2069) stripped from display text (kept in data). No pdf.js
  `AnnotationLayer` (it builds DOM from PDF strings) is used. DOMPurify is not adopted and not needed for this reason.
- **Malicious appearance streams.** We do not interpret them; pdf.js does, in the worker. Our flatten references AP streams as XObjects without
  parsing; a size and nesting sanity check (reference cycles, recursion depth) runs before touching an AP, and an AP referencing itself is
  skipped and reported.
- **Huge images.** Uploaded signature/image: sniff magic bytes, read dimensions from the header via `imageinfo.ts` **before** decoding, refuse above
  the existing `LIMITS.maxImagePixels` (100 MP) and propose a lower editor cap (25 MP target) with downscale to a long edge that is measured, not
  guessed; decode through the browser (`createImageBitmap`), never SVG/HTML/PDF-as-image; one image at a time while decoding; revoke URLs.
- **Decompression bombs.** PNG/JPEG headers checked as above; PDF stream expansion happens inside pdf.js/pdf-lib (we cannot cap their internals):
  keep the file cap (100 MB), page cap (2,000), canvas pixel cap, and a per-page render timeout with cancellation (`AbortSignal`, as `render.ts`).
  Residual risk: a small file with a huge decompressed stream can still exhaust memory; the tab fails, not the server.
- **Memory limits.** Cap objects per document (proposed 2,000), ink points per stroke (proposed 20,000 before simplification), history
  length, asset total (proposed 100 MB), field overlays per page; show a message instead of failing.
- **Fonts as untrusted binary.** Only our own pinned font files are parsed by fontkit (manifest SHA-256 verified at build; at runtime the fetched
  bytes are length- and header-checked). **No user font upload in v1.** Fonts embedded in the user's PDF are parsed by pdf.js only. fontkit has had
  parser bugs historically [unverified]; keep it on the pinned version and update through the dependency gate.
- **Privacy.** No analytics, no persistence by default. The only persistence is the opt-in saved signature (3.8). Dropped/opened file names stay
  in the tab and are used only to name the download via `baseName()`. The Privacy page lists the new local storage key and the delete control.
- **Signed/encrypted documents** warnings as in 2.5. **No claims** of legal validity.

---

## 8. BUILD PLAN

Agent roles and ownership (paths are exclusive; touching another role's files requires the lead):
- **Lead/Architect (L):** plan, decisions log, integration (registry/related/curation/index), docs, release gates. Owns
  `backend/app/registry/registry.py` entries, `frontend/src/generated/tools.json`, `lib/related.ts`, `lib/curation.ts`, `tools/index.ts`, `docs/*`,
  `THIRD_PARTY_NOTICES.md`.
- **Geometry/PDF engineer (G):** `lib/pdf/geometry/*`, `lib/pdf/viewer/*`, python verifiers.
- **Font engineer (F):** `lib/pdf/fonts/*`, `scripts/copy-fonts.mjs`, `check-font-assets.mjs`, `font-manifest.json`, notices text, dependency rows.
- **Forms engineer (FM):** `lib/pdf/forms/*`, `tools/pdfedit/FieldOverlay.tsx`, `FieldList.tsx`, `tools/FillPdfForm.tsx`.
- **Editor engineer (E):** `lib/pdf/annotate/*`, `tools/pdfedit/{ObjectLayer,Toolbar,PropertiesPanel,ObjectList,SignatureDialog,useKeyboard}.tsx`, `tools/EditPdf.tsx`.
- **UX/a11y reviewer (A):** reviews, owns `docs/` accessibility script and mobile pass; no production code.
- **QA/oracle engineer (Q):** fixtures, `gen_*.py`, `verify_*.py`, Vitest geometry/forms tests, Playwright specs under `e2e/pdf-forms-*.spec.ts`.
- **Security reviewer (S):** review of M4/M5/M7 diffs against section 7.
Shared files `EditorShell.tsx`, `PageView.tsx`: owned by E, FM may only add through agreed props.

Size: S under 2 days, M 3-8 days, L more than 8 days (relative, as in GAP_ANALYSIS; not measured).

| M | Milestone | Owners | Size | Pass/fail acceptance criteria |
|---|-----------|--------|------|------|
| M0 | Decisions and spikes. Owner answers section 9. Spikes: S1 pdf-lib flatten vs spec on offset-BBox/`/Matrix` AP; S2 fontkit bundle cost (Vite build) + WOFF parse + Devanagari/Vietnamese vs HarfBuzz; S3 pdf.js annotation id to pdf-lib ref join; S4 `FontFace` from ArrayBuffer under the project CSP; S5 pdf.js `saveDocument` fidelity vs ours | L, G, F, FM | M | Written results appended to this plan or a spike note with commands and outcomes; every [read from code] claim in section 2 marked confirmed or corrected; go/no-go list per spike |
| M1 | Geometry core, fixture generators, oracle scripts | G, Q | M | T-G1..T-G5 pass; pypdfium2 marker script runs on the whole rotation/box grid with zero failures; page-box fixture grid committed; CI step added |
| M2 | Fonts: dependency gate, assets pipeline, notices, loader, coverage | F, L | M | `@cantoo/fontkit` and `@fontsource/noto-sans` rows in DEPENDENCIES.md with LICENSE files read; THIRD_PARTY_NOTICES entry; `check-font-assets` green; T-FN1..FN8 pass; build copies fonts, nothing font-related in any JS chunk; budget script numbers recorded; `npm run licences` and `licence-texts --check` pass |
| M3 | Viewer: page list, lazy render, zoom, cache, thumbnails (reuse organizer renderer) | G, E | M | 100-page and 1,000-page fixtures scroll without more than N canvases alive (N=visible+1, asserted); canvas freed after scroll (width 0); oversize page message; cancel works; no network |
| M4 | Fill PDF form: read, overlays, values, keyboard/tab order, writer, flatten, XFA/signed/encrypted handling, entry page, registry | FM, Q, A | L | T-F1..F20 pass; E1, E2, E11, E12 pass; flattened output has zero widgets (pypdf) and matches render within the calibrated tolerance on pdf.js and PDFium; no silent field drop (asserted); manual keyboard-only run recorded; honest messages exist for every row in 2.5 and 2.10 |
| M5 | Edit PDF core: object model, reducer, undo/redo, export (text, shapes, ink, highlight, whiteout/cover, image) | E, G, Q | L | T-A1..A16 pass including hostile content stream; text extraction equals input; pdfium/pdf.js placement within tolerance on the full grid; document integrity checks pass |
| M6 | Edit PDF interaction: select/move/resize/rotate, snapping, keyboard equivalents, properties panel, touch and stylus, zoom, multi-page, live regions | E, A | L | Keyboard-only creation/move/resize/delete/undo of every object kind (E3); axis of WCAG 2.5.7 alternatives present for every drag; touch drawing test on Pixel 7 emulation (E14); a11y reviewer sign-off list |
| M7 | Signature: draw/type/upload, placement into signature fields, opt-in saved signature, Sign PDF alias | E, FM, S | M | E4-E6, E13 pass; default storage empty; delete works; legal wording present; S review done |
| M8 | Integration and docs: registry entries, `tools.json` regeneration (stale-check test), titles/meta, related/curation, Privacy page, About licences, budget routes, TOOLS_PDF_FORMS_ANNOTATE.md, PROJECT_STATUS, GAP_ANALYSIS update | L | M | Registry/related/curation tests pass; SEO stubs generated; bundle budget script passes with new routes; docs updated with real command outputs |
| M9 | Hardening and release gate: measured performance and memory, real-device mobile pass, screen-reader pass, Firefox/Safari check, security review, final tolerance calibration, `qpdf --check` on the server image | Q, A, S, L | M | Numbers recorded in the docs (or "not measured"); manual passes recorded with date and device; every open risk below has a status; no critical issue open |

Sequence: M0 -> M1 -> M2 in parallel with M3 -> M4 and M5 in parallel (different owners) -> M6 -> M7 -> M8 -> M9. Fill (M4) can ship before Edit (M5-M7)
if the owner wants an earlier first release; the signature then arrives with Edit.

### Risk register
| # | Risk | Likelihood / impact | Mitigation |
|---|------|--------------------|-----------|
| R1 | Coordinate transform wrong for some rotation/box/UserUnit | M / **H** | Single matrix, differential test vs pdf.js, two independent renderers, random grid, runtime cross-check, refuse UserUnit != 1 if engines disagree |
| R2 | Existing page content leaves unbalanced `q` or CTM | M / H | Wrap content streams, fixture T-G5/A9 |
| R3 | pdf-lib flatten drops or misplaces widgets | H / H | Own flatten, no silent drop, oracle comparison; M0 spike S1 |
| R4 | Appearance streams differ between viewers (Acrobat, Preview) which we cannot test | H / M | State the limit; test pdf.js and PDFium; manual-check list; `/NeedAppearances` rule decided by evidence |
| R5 | Non-Latin or complex scripts render wrongly | M / H | Ship only simple scripts; coverage guard; refuse unsupported; S2 gate before any new script |
| R6 | Silent `.notdef` boxes in custom font text | M / H | Pre-layout coverage check; round-trip test T-FN2 |
| R7 | Licence/notice mistake for fonts | L / H | Audit in section 4, manifest hash gate, notice text, scoped allowlist; optional legal opinion |
| R8 | fontkit bundle size or runtime parse issues | M / M | Lazy chunk, measure in M0, WOFF choice |
| R9 | Memory/crash on big PDFs or phones | M / H | Page cache, caps, lower mobile caps, measured heap in M9, worker if long tasks |
| R10 | XFA/hybrid forms produce files that look wrong in Acrobat | M / M | Detect, confirm, delete XFA only with consent, document, no Acrobat test claimed |
| R11 | Overlay input mismatch with iOS zoom/keyboard | M / M | Docked editor on touch, real-device pass |
| R12 | Accessibility gaps in an editor UI (the highest-risk area per GAP D7) | M / H | Keyboard equivalents for every drag, numeric panel, live regions, manual screen-reader script, a11y reviewer gate |
| R13 | Users mistake whiteout for redaction | H / H | Rename to "Cover", permanent text, test that text remains, no "redact" word |
| R14 | Users mistake visual signature for legal e-signature | M / M | Fixed wording on both pages |
| R15 | Sibling organizer conflicts (shared files, renderer duplication) | M / L | No edits to its files; reuse its thumbnail renderer if landed; no `shared.tsx` edits |
| R16 | pdf.js security advisory affects font handling | L / H | Pin and update through gate, `isEvalSupported:false`, CSP |
| R17 | pdf-lib fork maintenance risk | M / M | Already the project's dependency; our layer isolates calls behind `lib/pdf/*` |
| R18 | Saved-signature privacy complaint | L / M | Off by default, explicit consent text, delete, Privacy page entry |

---

## 9. OPEN DECISIONS FOR THE OWNER (each with my recommendation)

| ID | Decision | Recommendation |
|----|----------|----------------|
| D1 | Ship a third entry "Sign PDF" as a preset of Edit PDF? | Yes: same component, own page and wording; costs almost nothing; drop if you regard it as a duplicate page. |
| D2 | Default export for filled forms: keep fillable or flatten? | **Keep fillable** preselected, flatten as an equally visible second choice with plain explanation. Reason: recipients often need field data; flatten is irreversible. |
| D3 | Real PDF annotations or flattened content? | Flattened content in v1; revisit optional real markup annotations only after pypdf/pdf.js/PDFium tests exist. |
| D4 | Allow an opt-in locally saved signature? | Yes, unchecked by default, local only, with a delete button and Privacy-page entry. If you prefer the absolute "nothing is ever stored" line, drop it; the cost is re-drawing each time. |
| D5 | Which scripts to ship? | v1: Latin, Latin Extended, Cyrillic (+ext), Greek (+ext), Vietnamese, in four styles (upper bound 650,444 bytes WOFF, lazy). Devanagari/Hebrew/Thai later after the shaping spike; Arabic only with a bidi decision; **no CJK** (tens of MB, unproven pipeline). |
| D6 | Font source: npm `@fontsource/noto-sans` 5.3.1 (dev dependency, copied at build, manifest hashes) or commit the font binaries? | Dev dependency plus manifest; reproducible and carries the licence file. |
| D7 | Add OFL-1.1 to the licence allowlist, scoped to the named font packages only? | Yes, scoped, with the new asset gate. (D2 in GAP_ANALYSIS is the general font approval you gave; this is the scoping.) |
| D8 | Typed-signature fonts: Noto Sans Italic only, or audit extra OFL handwriting fonts? | Noto Sans Italic in v1; add 2-3 script fonts later only with the same audit. |
| D9 | Hybrid XFA forms: allow with consent after deleting the XFA layer, or refuse? | Allow with consent; refuse pure XFA. |
| D10 | Encrypted forms (including owner-password-only ones with fill allowed)? | Keep refusing and point to Unlock PDF (existing policy); revisit browser-side decryption later. |
| D11 | Home "Common jobs" tiles for the two tools (replace two image tiles)? | Yes, as proposed in 1.4; editorial choice. |
| D12 | The name "Edit PDF" despite not editing existing text? | Keep "Edit PDF" for findability, with the honest description and first-line statement; fallback name "Annotate and sign PDF". |
| D13 | Move export to a Web Worker? | Only if M9 measures long tasks; no premature worker. |
| D14 | Support pages with `/UserUnit` != 1? | Support if PDFium and pdf.js agree in tests, otherwise refuse with a message. |
| D15 | Hand-off of the result between Fill and Edit (in-memory, no persistence) in M8, or text-only links? | Build the in-memory hand-off if M8 time allows; links are enough for the first release. |

---

## Appendix A. Facts measured or checked in this session (for reproducibility)
- `npm view @fontsource/noto-sans`: version 5.3.1, licence OFL-1.1, 476 files, 7,217,625 bytes unpacked. Extracted in a scratch folder; the sizes
  in 4.8 are file sizes of that tarball. fontTools 4.68.0 read `OS/2.fsType` (0 for all files read), name ID 0 (copyright), cmap sizes.
  Name ID 13 (licence description) is absent; ID 14 holds "https://openfontlicense.org" (so the licence text is **not** inside the files, hence
  `OFL.txt` beside them is mandatory).
- Union of the seven subsets: 2,237 code points, identical for regular and bold; U+2713, U+2714, U+2610, U+2611, U+2612 are absent.
- `@cantoo/fontkit` 2.0.12: `dist/browser-module.mjs` 555,918 bytes raw / 128,496 gzip (gzip CLI default); licence MIT; dependencies as in 4.7.
- `@cantoo/pdf-lib` 2.11.1: no `NeedAppearances` and no `UserUnit` reference in `cjs/`; `getCropBox()` does not intersect with MediaBox;
  `getRotation()` returns the raw value; `getContentStream()` does not wrap existing content; flatten uses translate only and swallows per-widget errors.
- `pdfjs-dist` 6.5.438: `PageViewport` multiplies scale by `userUnit`; `view` is the CropBox/MediaBox intersection with MediaBox fallback;
  `rotate` normalised; `getAnnotations` exposes widget data listed in 2.2.
- Local tools present: pypdf 7.0.1, reportlab 5.1.0, pypdfium2 5.15.2, fonttools 4.68.0, Pillow 13.0.0. Not present: qpdf, mutool, pdftoppm.
- Not verified: Acrobat/Preview/Foxit/mobile behaviour; iOS Safari input zoom; canvas size limits on Safari; PDFium UserUnit support; viewer support
  for Multiply blending beyond pdf.js/PDFium; whether pdf-lib flatten weaknesses reproduce (S1); the pdf.js-id to pdf-lib-ref join (S3); `FontFace` from an
  ArrayBuffer under the CSP (S4); the WCAG 2.5.7 and ISO 32000 URLs and clause numbers quoted from memory; licence files of fontkit's transitive packages;
  PDFium wheel `BUILD_LICENSES`; any legal question (this is not legal advice).

## Appendix B. Primary-source URLs
- SIL OFL 1.1 text: https://openfontlicense.org/open-font-license-official-text/ ; FAQ: https://openfontlicense.org/ofl-faq/ ; also https://scripts.sil.org/OFL
- Noto Sans upstream: https://github.com/notofonts/latin-greek-cyrillic (OFL.txt: https://raw.githubusercontent.com/notofonts/latin-greek-cyrillic/main/OFL.txt)
- Fontsource: https://github.com/fontsource/font-files ; package https://www.npmjs.com/package/@fontsource/noto-sans
- fontkit: https://github.com/foliojs/fontkit ; fork https://github.com/cantoo-scribe/fontkit ; npm `@cantoo/fontkit`
- OpenType OS/2 `fsType`: https://learn.microsoft.com/en-us/typography/opentype/spec/os2
- pypdfium2: https://github.com/pypdfium2-team/pypdfium2 ; reportlab: https://pypi.org/project/reportlab/ ; sample files: https://github.com/py-pdf/sample-files
- pdf.js: https://github.com/mozilla/pdf.js ; pdf-lib fork: installed package README and `LICENSE.md` (MIT)
- PDF specification (free copy of ISO 32000-2): https://pdfa.org/resource/iso-32000-2/ (not fetched in this session)

## M0 results (spikes run before the build; real findings)

- S1 flatten: `pdf-lib` `form.flatten()` on the offset-BBox appearance fixture (`offset-ap.pdf`) draws the appearance block off the page, so the tool uses its own flatten (ISO 32000 appearance-to-Rect matrix). Checked on 5 offset-BBox placements by `verify_forms_pypdf.py`.
- S2 content wrapping: `PDFPageLeaf.normalize()` already wraps existing content in `q`/`Q` (autoNormalizeCTM default true). The export additionally prefixes `Q` once per net unbalanced `q` found by its own scanner (`pdfOps.scanDepth`, which skips names such as `/q gs`), so leftover graphics state in a hostile page cannot move added content (5 hostile q/CTM variants pass).
- S3 `NeedAppearances` and joins: forms are read and written only with pdf-lib, keyed by the field object reference ("N G R"), never by name (duplicate names exist in `dup-names.pdf`); saved with `updateFieldAppearances:false` and our own appearance builder for values outside WinAnsi. No pdf.js annotation id join is needed.
- S4 fonts under the production CSP: Noto WOFF bytes are fetched from our own origin and registered with `FontFace` from an ArrayBuffer. Verified in Chromium with the production CSP string injected as a response header on every response (`e2e/edit-pdf.spec.ts`, "works under the production Content-Security-Policy"): 0 `securitypolicyviolation` events, at most 4 font files fetched for Greek plus Cyrillic text (not all 28). Not run through the real nginx.
- S5 pdf.js options: `pdfjs-dist` 6.5.438 `getDocument` has no `isEvalSupported` or `enableScripting` option and its built files contain no `eval` or `new Function`; scripting cannot run. Not passed.
- Geometry corrections to section 5: display units are pdf.js `getViewport({scale:1})` of the displayed page, so the scale is 1 (the plan's `1/UserUnit` was wrong because pdf.js already multiplies by UserUnit). A CropBox that does not intersect the MediaBox is shown by pdf.js as the MediaBox but by PDFium as an empty page: the export refuses it. PDFium ignores UserUnit for page size but relative placement agrees with pdf.js, so UserUnit other than 1 is supported.
- Fonts findings: fontkit default OpenType features break extraction (`ccmp` splits a Vietnamese letter into two glyphs and writes a stray U+0003 into ToUnicode); all features are switched off in layout, so preview widths equal the PDF `/W` widths. Subset unicode ranges are inexact (the Latin file claims U+2020 but only latin-ext has it), so the loaded font's glyph table is authoritative. Noto Sans Italic lacks U+20C0. NFC normalisation is applied (singletons such as U+0374 change). `fsType` is 0 in all 28 files.
- `getOptions()` of a pdf-lib choice field returns `[export, display]` pairs in the order the reader gives them; the tool shows display text and writes the export value.

## Status (end of this session)

Done and verified (see numbers in `docs/TOOLS_PDF_FORMS_ANNOTATE.md`):
M0 spikes; geometry core; fonts pipeline and coverage check; shared lazy viewer; Fill PDF form (all field types, validation, list plus on-page entry, undo/redo, own flatten, XFA and signed-document consent, no-fields fallback to the editor); Edit PDF (text, picture, rectangle, ellipse, line, arrow, freehand, highlight, underline, strike, Cover, signature draw/type/upload, select/move/resize/rotate, numeric properties, undo/redo, multi-page, keyboard alternatives, live announcements, touch); Sign PDF preset; registry, tools.json, tool mappings, curation, related links, two Home tiles; docs; Vitest, pypdf/PDFium oracles, Playwright desktop and mobile.

Not done or not verified: Acrobat, Preview, Foxit, `qpdf --check`; Firefox and Safari; iOS Safari; real touch devices and pencil; screen readers (NVDA, VoiceOver, TalkBack); the real nginx CSP; annotation objects (v1 flattens everything onto the page by decision D2); text editing of existing content (not offered); CJK and complex scripts (refused with a named character); PDFium's own form-highlight rendering was not calibrated (informational diff only); the `add` reducer step does not merge the first async text-height sync (handled by the history-free `sync` action instead).

### Status addendum: Match text style (eyedropper) for Edit PDF

Done: font-name parsing, colour estimation from rendered pixels, text-run reading with size and geometry, Match style tool, keyboard "Pick from page text", per-page style list, read-only original font name with "Closest match" wording, pixel pick for pages without text; unit, pdf.js and Playwright tests; docs in `docs/TOOLS_PDF_FORMS_ANNOTATE.md` and `docs/SITE_UX.md`. Not done: reading fill colour from the operator list (pixels used instead), grouping styles by colour, line spacing and alignment detection, existing-text editing (non-goals). Not verified: Firefox, Safari, real touch devices, screen readers, pages with transparency groups or patterns behind text.
