# Text tools

Five browser-only tools (registry category `developer`, shown under the **Text** group on Home; the grouping is a
frontend display concern in `frontend/src/lib/site/catalog.ts`, there is no backend `text` category). Plus the
existing Text diff checker (documented in `TOOLS_DEVELOPER.md`). Nothing is uploaded; there is no backend route.

| Tool | ID | Logic | UI |
|------|----|-------|----|
| Case converter | `text-case-converter` | `src/lib/text/caseConvert.ts` | `src/tools/text/CaseConverter.tsx` |
| Word and character counter | `word-counter` | `src/lib/text/stats.ts` | `WordCounter.tsx` |
| Line tools (sort, dedupe, number...) | `line-tools` | `src/lib/text/lines.ts` | `LineTools.tsx` |
| Find and replace | `find-replace` | `src/lib/text/regexCore.ts` | `FindReplace.tsx` |
| Regex tester | `regex-tester` | `regexCore.ts` + `regexRunner.ts` + `regex.worker.ts` | `RegexTester.tsx` |

## Decisions and definitions
- **Case converter.** UPPER/lower use `toLocaleUpperCase/LowerCase` (full Unicode mappings: `straße` -> `STRASSE`, Greek
  final sigma, Turkish dotted I with the optional language field, emoji and combining marks untouched). Title case
  capitalises the first letter after any non-letter (apostrophes do not start a new word). camelCase, PascalCase,
  snake_case, kebab-case and CONSTANT_CASE split text into words at separators, lower-to-upper boundaries and
  acronym ends (`HTTPServerError` -> `http_server_error`); symbols and emoji act as separators there, and
  acronyms are flattened (`HTTPServer` -> `httpServer`).
- **Word counter.** Characters are grapheme clusters (`Intl.Segmenter`), so an emoji ZWJ family is one character.
  A word is a whitespace-separated token containing a letter or digit (this equals `wc -w` for ordinary text;
  stand-alone punctuation such as `-` is not counted, unlike `wc`). Tokens with Han, kana, Thai, Khmer, Lao or
  Myanmar text use the browser's word segmenter; that count is approximate. Sentences use `Intl.Segmenter` with a
  single line break treated as a space. Reading time = words / 200 per minute (a convention, not a measurement).
- **Line tools.** Alphabetical sort uses `Intl.Collator` for the chosen/browser language, or raw UTF-16 order
  (like `LC_ALL=C sort`). Number sort reads the leading decimal number (like `sort -n`); lines with no number
  go last in original order. All sorts are stable. Shuffle uses `crypto.getRandomValues` with rejection sampling
  (no modulo bias). De-duplication compares after NFC normalisation, optional trim/case-insensitive, keeps first
  or last, preserves order and reports how many lines were removed.
- **Find and replace / Regex tester.** Dialect: JavaScript (ECMAScript) regular expressions (differs from PCRE and
  Python). Plain-text mode escapes the pattern and treats `$` in the replacement literally. "Whole words" uses
  Unicode lookarounds (`\p{L}\p{N}_`), not ASCII `\b`. Replacement supports `$1`, `$&`, `$<name>` in regex mode.
  The regex always runs in a fresh **Web Worker that is terminated after 2 seconds**, so catastrophic patterns
  report "Stopped after 2 seconds" instead of freezing the tab. Match storage is capped (1000 in the tester; the
  total is still counted); highlighting is capped at 1000 matches. The text is rendered through React text
  nodes (never `innerHTML`).

## Known limitations
- Word/sentence counts for CJK/Thai text are approximate; sentence counting follows ICU rules, which can differ
  from other tools on abbreviations ("e.g.", "Dr.").
- `Intl.Segmenter` needs a current browser (Chrome 87+, Safari 14.1+, Firefox 125+).
- Regex features depend on the browser's JavaScript engine (for example lookbehind and `v` flag support).
- The time-out is wall-clock; a slow device may stop a pattern that a fast one finishes.
- Case-converter locale rules are only as good as the browser's ICU data.
- Only Chromium was tested. No manual screen-reader audit.

## Tests
- Vitest `src/lib/text/text.test.ts` (47 cases): fixture tables for every case style; Unicode (ß, final sigma,
  Turkish I, combining marks, emoji, Cyrillic); `wc -w` oracle value (20) and grapheme/ZWJ/flag counts; `sort -n` and
  `LC_ALL=C sort` oracle orderings (values produced with GNU coreutils in Git Bash, 2026-12-11); a seeded
  200-iteration property test (permutation, idempotence, stability); chi-square uniformity of `randomBelow`
  (60 000 draws, 6 buckets, critical value 20.5 at p=0.001) and a forced-biased-source test proving rejection
  sampling; regex matches compared with `String.matchAll`; literal/`$` handling; whole-word Unicode boundaries;
  invalid patterns/flags; match cap; `__proto__` group names.
- Playwright (`e2e/text-tools.spec.ts`, desktop and Pixel 7): each tool end to end including a downloaded file, and a
  ReDoS test: `(a+)+$` on 60 `a` + `!` shows "Stopped after 2 seconds" within 8 s and the page keeps working
  (a normal pattern runs afterwards); plus "no non-GET requests".

## HTML to Markdown and Markdown to PDF (added 2026-12-13)
Both run in the browser; nothing is uploaded and there is no backend route. Registry ids `html-to-markdown` (developer
group, text file type in and out) and `markdown-to-pdf` (PDF group).

### HTML to Markdown (`html-to-markdown`)
- Logic `src/lib/dev/htmlToMarkdown.ts`, UI `src/tools/dev/HtmlToMarkdown.tsx`. turndown 7.2.5 and turndown-plugin-gfm 1.0.2
  (both MIT, see `docs/DEPENDENCIES.md`) are imported on demand, so they are separate lazy chunks (gzip: turndown 4.1 kB,
  GFM plugin 0.9 kB) and are not part of the Home or the other text tools' load.
- Input is parsed with `DOMParser` into an inert document: scripts do not run, images are not loaded, nothing is
  inserted into the page, nothing is fetched. `script, style, iframe, object, embed, applet, noscript, template` are
  removed with their content; `link, meta, base, title` are dropped; form controls are removed (a button keeps its label).
  `javascript:` and `data:` link addresses lose the link and keep the text, and an over-long `data:` image address is blanked.
- Limit: 5,000,000 characters of text (the shared text-tool cap); a larger file is refused with a message. Measured
  (Node 24 + jsdom, not a browser): 4.41 million HTML characters convert to 3.01 million Markdown characters in 14.5 s.
- Options: heading style (`#` or underlined), bullet character, fenced or indented code, GFM tables/strikethrough on/off.
- What is lost is listed above the result, with counts: removed elements; images (become `![alt](address)`, the picture is
  not included and never loaded); underline, super/subscript, `mark`, `kbd`, `abbr` etc. (text kept); collapsible
  `details`; definition lists (plain paragraphs); colours, fonts and alignment; merged table cells (colspan is expanded into
  empty cells, rowspan is not representable); nested tables; table cells holding paragraphs, lists or line breaks (squeezed to
  one line); drawings, audio and video; form controls.
- Tables: Markdown tables need a header row. A table without one gets its first row as the header (reported). A pipe in a
  cell is escaped. Column alignment from `align` attributes is kept (`:--`, `:-:`, `--:`). With GFM off, a table becomes plain
  paragraphs (reported). The plugin's single-tilde strikethrough is replaced by `~~x~~`, which every renderer reads.
- Text that would turn into markup is escaped (`*`, `_`, `#`, `1.` at line start, `[`, and `<` or `&` that would read as HTML
  or an entity).
- Not supported: reading CSS to decide structure, `<br>` inside table cells, reference-style links, footnotes, task-list
  item nesting beyond what turndown-plugin-gfm does, and any attempt to fetch images or stylesheets.

**Accuracy, measured.** 89 fixtures in `src/lib/dev/htmlToMarkdown.fixtures.ts` (headings, emphasis, code, links, images,
lists, quotes, tables, strikethrough, task lists, entities, escaping, Unicode, safety cases, empty input and style options).
Every expected output was written by hand from the CommonMark rules, not copied from the tool's output; the `how` field of
each fixture says how it was derived: 64 follow directly from a CommonMark rule, 5 are a style convention chosen by this tool
(setext, `*`/`+` bullets, indented code), 10 are security behaviour, 10 are cases where Markdown cannot express the input and
the expectation is the closest plain form. Result: 89 of 89 equal. Two independent round trips: (1) in Vitest,
HTML -> Markdown -> `marked` -> HTML, text content equal for 82 of 82 fixtures that keep their content (7 fixtures drop
content on purpose: scripts, styles, form values, head); (2) `frontend/scripts/verify_html2md.py` renders the Markdown with
markdown-it-py (a different engine) and compares with the source HTML using only the Python standard library parser: text
equal for 82 of 82 and the multiset of structural tags (headings, lists, quotes, code, links, emphasis, tables, images,
rules) equal for 68 of 68 fixtures that are fully expressible. Task-list markers are the one known difference in text, because
markdown-it core has no task-list extension (the script removes the literal `[x]`). Pandoc was not available. This is a corpus
of small cases, not a measurement on real-world pages; real pages with layout tables or script-built content will lose more.

### Markdown to PDF (`markdown-to-pdf`)
- Logic `src/lib/pdf/md/` (`parse.ts`: marked's lexer only, nothing is rendered to HTML; `layout.ts`: our own line breaking,
  page breaks and decorations; `render.ts`: @cantoo/pdf-lib drawing; `options.ts`: light option constants so the tool page loads
  without pdf-lib), UI `src/tools/MarkdownToPdf.tsx`. Fonts: the Noto Sans pipeline of Edit PDF (regular, bold, italic,
  bold italic; Latin, Latin-Ext, Cyrillic, Greek, Vietnamese), loaded from our own origin when first needed; code is built-in
  Courier (not embedded, WinAnsi characters only).
- Options: A4 or US Letter; margins 15, 20 or 25 mm; base text size 8 to 18 pt.
- Supported: headings 1 to 6 (kept with at least two following lines, never alone at a page bottom), paragraphs with bold,
  italic, strikethrough, inline code and hard breaks, links (the address is shown after the text, and http, https, mailto and
  tel links also get a clickable link annotation), ordered, unordered, nested and task lists, quotes (nested, a bar on every
  page they cover), fenced and indented code (wrapped by character, indentation and blank lines kept, background on every page
  it covers), horizontal rules and simple pipe tables.
- Tables: column widths come from the longest cell text per column, clamped, so every page of a table lines up; cells wrap;
  header row filled; a row that does not fit moves to the next page whole, and a row taller than a page is split by lines.
  The header row is not repeated on later pages; column alignment markers are not applied (a note is shown).
- Wrapping: at spaces; a word longer than the line (a 100,000-character string was tested) breaks between characters.
  Paragraphs of four lines or more keep two lines at each end of a page break; shorter ones stay together.
- Refused, naming the character: anything outside the fonts (Chinese, Japanese, Korean, Arabic, Hebrew, Indian scripts,
  emoji) and control characters, by name and code point, before any PDF is made. Also refused: more than 500,000 characters,
  more than 1,000 pages, text size outside 8 to 18.
- Reported, never dropped silently: images (shown as `[Image: description]`), HTML in the Markdown (shown as text), links
  with relative or other addresses (text only), nesting deeper than 12 levels (drawn at the 12th indent).
- Not supported: images, HTML rendering, maths, footnotes, syntax colouring, page numbers, table of contents, repeated table
  headers, right-to-left and complex scripts, document metadata beyond the title taken from the first heading.
- Measured (Node 24 + jsdom, not a browser): 479,911 characters of Markdown make 224 pages (2.4 MB) in 4.8 s.

**Verification.** `src/lib/pdf/md/md.test.ts` (24 cases: margins for both page sizes and all margins, word order and
wrapping, 100,000-character word, heading keep-with-next over 30 page positions, widow/orphan over 30 positions, lists,
tables (wrapped, split, taller than a page), code and quote decorations on every page, links, images and HTML, entities,
task lists, faces, Latin/Cyrillic/Greek/Vietnamese, refusal of CJK, RTL, emoji and control characters, empty and oversize
input, 300-level nesting, a 1,000-page limit, a loadable PDF). `frontend/scripts/verify_md2pdf_pypdf.py` is the independent
oracle (pypdf, pypdfium2, markdown-it-py; dev only) over the corpus `frontend/scripts/md2pdf_corpus` (7 documents, A4 and
Letter, different margins and sizes): 14 PDFs, 56 pages, all pass: page count and size; extracted text equals the intended
text page by page; the letters of the source text (from markdown-it-py) appear in the PDF text in order; Noto fonts are
embedded CID fonts, Courier is the standard font; link annotations equal the intended addresses and lie inside the page;
no PDFium character box outside the margins (0.5 pt sideways, 3 pt vertically); and for 2,146 of 2,146 text runs PDFium's
character boxes sit where the layout placed them (first character at the run's x, last character at its end, baseline
within half the text size). The oracle was checked to fail when an expected position is shifted by 5 pt or a margin is
overstated. Playwright `e2e/html-md-pdf.spec.ts` (desktop and Pixel 7, 10 runs): both tools end to end with downloads
decoded (the PDF is parsed by pdf.js text extraction and pdf-lib; the Markdown file equals the screen), keyboard operation,
no horizontal scroll at 360 px, no console errors, no request to another origin, no request with a body. pdf.js is used for
text extraction only; the pages were rendered with PDFium (pypdfium2) and inspected by eye for tables, lists, quotes and code.
Not verified: Acrobat, Preview and mobile viewers, Firefox and Safari, screen-reader use of the two pages.
