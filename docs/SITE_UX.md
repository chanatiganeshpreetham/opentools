# Site structure, UX and accessibility notes

## Tool catalogue

- `backend/app/registry/registry.py` stays the single source of tool metadata. `backend/scripts/export_tools.py`
  writes it to `frontend/src/generated/tools.json`; the frontend reads that file (no API call to list tools). A pytest
  test and a CI step fail when the file is stale. Regenerate: `cd backend; PYTHONPATH=. python scripts/export_tools.py`.
  (`src/generated` is in `.prettierignore`, otherwise Prettier reformats it and breaks the drift check.)
- Each tool has `keywords` (lowercase, unique) used by search. Browser-only tools have a registry entry and no backend route.
- Grouping is done on the frontend only (`src/lib/site/catalog.ts`): PDF, Images, Spreadsheets and data, Text, Developer,
  Business. A new text tool must be added to `TEXT_TOOL_IDS`; other tools group by their registry category.

## Pages

- Home: category chips (`aria-pressed`), "Runs in your browser" filter, search with URL state (`?q=&cat=&local=1`), `/`
  focuses the search, live result count, empty state with a reset, Favourites and Recently used (IDs only, in
  `localStorage`, clearable on the Privacy page), and a "Coming later" list of planned tools.
- Tool page (`ToolShell`): breadcrumb, one `h1`, favourite button, processing-mode badge with an explanation, the tool,
  limits, privacy and retention text, related tools. Title and description are set per tool (`src/lib/site/meta.ts`,
  at most 60 and 160 characters).
- Privacy page is generated from the catalogue (which tools run locally, which upload, retention).
- 404 page with search. An error boundary wraps the app.
- `vite build` writes `dist/tools/<id>.html` stubs (title and description for link previews and crawlers; the app still
  renders client-side), `robots.txt`, and `sitemap.xml` only when `SITE_URL` is set. nginx serves `$uri.html`.

## Dark mode

Tailwind colour variables are redefined under `.dark` (`src/index.css`). The choice (system/light/dark) is stored under
`opentools.theme`; `public/theme-init.js` sets the class before first paint and is an external file because the CSP
forbids inline scripts. `src/lib/site/contrast.test.ts` checks the WCAG ratios of every text/background pair used, in
both themes. Reduced-motion is respected.

## Accessibility measures actually in place

Labels on every control, `aria-live` result counts and file-added announcements, rejected-file notes that list accepted
formats, focus returned to the file picker after "Process another file", 44 px touch targets, visible focus ring,
keyboard-operable menu with Escape. Checked by Playwright role/label queries on desktop and Pixel 7 (no axe tooling by
decision). NOT done: a manual screen-reader pass, Firefox/Safari checks, zoom/reflow audit beyond 360 px.

## Keyboard shortcuts (UX-9) and footer (UX-14)

Delivered: `/` focuses the tool search (Tools page), `?` opens a shortcuts dialog (focus moves into it and returns on close),
`g` then `h` goes to the Tools page, Escape closes the dialog or the menu. Bare-key shortcuts are ignored while typing in a
field or with Ctrl/Alt/Cmd held. The footer has Privacy, "About and licences" (MIT text, every direct runtime library with
its licence; a unit test fails if the list and package.json diverge) and a Keyboard shortcuts button.

Deferred, with reasons:

- Ctrl/Cmd+Enter to run: almost every tool converts live as you type; the few tools with a run button are file tools
  where Enter on the focused button already works. Revisit if a tool gains a long-running text action.
- A "Source" link in the footer: no public repository URL exists yet. The About page says so and must be updated at release.
- Escape-to-cancel a running job: jobs have a Cancel/start-over button; no global cancel was added.

## Workers (UX-15)

Run in Web Workers: spreadsheet jobs, regex execution (time-limited). Still on the main thread: pdf-lib operations, image
processing, hashing, and the text diff. The diff was measured instead of assumed: the algorithm needs 36 ms to refuse a
2,500-line total rewrite and about 140 ms for 100,000 lines with 990 replaced lines (the largest case inside the 2,000-edit
cap); in the browser the 2,500-line paste needs 59 ms. The 22 s once reported was Playwright's `fill()` of a 2,500-line
textarea (measured: about 12 s even on the JSON tool); the e2e tests now paste natively. No worker is needed for the diff.
Moving PDF and image work to workers remains a possible future improvement; large files can briefly block the tab.

## Visual and interaction pass (UX design-engineer pass, 2026-12-12)

Scope: look, feel and keyboard/touch behaviour. No tool logic changed. `dist/` was NOT rebuilt by this pass; a build of the
working tree (`npm run build`) is needed before the changes show on :4173 or in e2e runs.

What changed

- Tokens and base (`src/index.css`): `scroll-padding-top` for the sticky header, balanced headings, explicit `::selection`
  in both themes, `.ot-card` hover/focus ring (`:has(a:focus-visible)`), `.tool-skeleton` and `.ot-spinner` (both stop
  under `prefers-reduced-motion`). The palette-variable approach for dark mode is unchanged.
- Layout: sticky header with logo mark, visible skip link (fixed, bordered), `<main tabindex=-1>` that receives focus
  and scrolls to top after a route change (not on first load), footer as its own band, 44 px targets for nav, theme
  select and footer links.
- Home: shorter value statement plus two plain facts (local tools never upload; open source, no sign-in), search with
  icon and `Enter` = open first match, `ArrowDown/ArrowUp` walk the result links (only while a query is typed), `Escape`
  clears; category chips show counts (counts are `aria-hidden`, so accessible names are unchanged); 3-column card grid
  from `lg`; helpful no-results text. Whole card is one link (stretched title link); favourite button sits above it.
- Mode indicator: `ModeBadge` now has an icon (lock = Local, cloud = Server/Hybrid) in addition to text; colour is never the
  only signal. Cards show mode and category; the tool page shows a bordered mode line directly under the title.
- Tool pages (`ToolShell`): larger h1 (smaller on phones), limits and privacy side by side from `md`, 44 px related links,
  reserved 14 rem for the lazily loaded tool plus a shimmer skeleton (`role=status`, "Loading tool") to avoid a jump.
- `shared.tsx` (exports unchanged): dropzone has an upload icon, a visible "Browse files" affordance and a "Drop to add"
  state; primary/secondary buttons and inputs are at least 44 px high; `ErrorBox` adds a recovery line ("original
  files were not changed ...") under every message; `Status` shows a spinner; `ResultPanel` actions are a sticky bottom bar
  on phones so Download stays reachable.
- PWA-lite, no dependency: `public/favicon.svg`, `public/manifest.webmanifest` (display `browser`, no service worker, so
  nothing is cached or installable-offline), light/dark `theme-color` meta in `index.html`. CSP needs no change.

Checks run (real results)

- `npx tsc -b --noEmit`, `npx eslint .`, `npx prettier --check .` (see the final report for the last run).
- `npx vitest run src/lib/site src/App.test.tsx`: 36 tests pass (30 before; added: keyboard path Enter/ArrowDown/ArrowUp,
  Escape clears, skip link and landmarks, extra light/dark contrast pairs, theme-color meta matches page background).
- Browser pass on a scratch build (Chromium pane): 360, 768 and 1280 px widths, light and dark; Home, Merge PDF, Split PDF,
  Rotate PDF (error state and result state, produced from a hand-made 1-page PDF), Compress images, JSON formatter.
  No horizontal overflow at 360 px (`scrollWidth` 360). Tab order on Merge PDF: skip link, logo, nav, breadcrumb,
  favourite, file input, related links, footer. One `h1`, one `main`, no unlabeled form controls (DOM query).
  `layout-shift` entries read after load: 0 on Home and one tool page (weak evidence: entries before the script ran
  are not captured; the skeleton height is the real mitigation).

Before / after (observed)

- Before: tool area showed the text "Loading tool..." then pushed content down; flat 2-column cards with a text-only mode
  badge; dropzone was a dashed box of text; error showed one sentence with no next step.
- After: reserved skeleton, mode with icon, card-wide hit area, upload affordance, recovery line.

Not done / decided against

- A separate "Popular" section: a duplicate link per tool breaks unique link names that existing tests and screen-reader
  users rely on, and there is no usage data to say what is popular. Favourites and Recently used remain.
- Tool-internal markup (labels, native file inputs inside individual tools, textareas) is not restyled; for example the
  JSON tool's "Or load a file" is still a native input. That belongs to the tool owners.
- Moving the sticky action bar into each tool's own Run button: needs per-tool edits.
- Manifest icons are SVG only (no PNG), so Android install prompts may not appear; `.webmanifest` is not in nginx
  `gzip_types` (harmless).
- Still unverified: screen reader pass, Firefox/Safari, real touch devices, contrast of every Tailwind class combination
  used inside individual tools (only the token pairs in `contrast.test.ts` are asserted), jsdom prints a harmless
  "Not implemented: scrollTo" message in tests.

## Portal pass: jobs-first Home, names, next steps (2026-12-12, from docs/UX_AUDIT.md)

What changed (verified by vitest `portal.test.tsx`, `related.test.ts`, `curation.test.ts` and Playwright `e2e/portal-ux.spec.ts`):

- Names and search words. Registry names changed, ids unchanged: Compress PDF (was Optimize PDF (lossless)), PDF to JPG / PNG, JPG / PNG to PDF, Convert image (JPG, PNG, WebP), Protect PDF, Unlock PDF. Alternate wordings live in registry `keywords`. Compress PDF is honest: it removes wasteful structure and never changes image quality, so photo-heavy PDFs may barely shrink; the result shows before and after size.
- Home. Headline names the outcome; a "Common jobs" strip of 10 tiles comes first (list in `src/lib/curation.ts`, editorial, not usage data), then category chips, then each category with its top 8 tools and "Show all N". Choosing a category chip or searching shows everything. Recents are compact chips (max 4) with Clear; Favourites are compact chips. The keyboard hint is hidden on small screens and chips scroll sideways on phones.
- Related tools. Hand-picked 3 to 4 per tool in `src/lib/related.ts` (test: every id exists, none points to itself). Used by the tool page and by the "Next step" block that the shared result panels (`ResultPanel`, `LockResult`) show after success. The result panel also shows the output PDF's page count and size.
- Server tools. One short banner (`components/ServerBanner.tsx`) before any upload, with the long text behind a "Details" disclosure. The Privacy and retention section on each tool page still carries the full retention text.
- Header and footer. Header links: Tools (home), PDF, Images, Data, Text, Developer, Help; below 1024 px they sit behind the Menu button (it closes after choosing a link). New static Help and FAQ page (`/help`, counts and server tool list come from the catalogue). Footer has Tools, Help (including Report a problem) and About columns.
- First action. The file picker button is now a filled primary button ("Select PDF files", "Select images", ...); on touch devices (pointer: coarse) the sentence says "Tap to choose ..." instead of "drop it here".
- Mode badge text is "On your device" / "Uploads to our server"; text tools say "Your text stays in this browser tab."
- About no longer claims "open source"; it says the code is MIT licensed and that a source link will be added when the repository is public. Home meta description no longer says open-source.
- NotFound sets `<meta name="robots" content="noindex">` while shown (`useDocumentMeta(..., true)`).

Not done in this pass (see UX_AUDIT numbers): thumbnails and drag handles for Split/Reorder/Merge (11, 12), a per-tool How it works and FAQ section (17), the "Not available yet" search note and word-boundary search (14), per-error recovery lines for every browser tool (13: only the generic line was shortened), a "Start over" rename (kept "Process another file" because six e2e specs use it), splitting Developer into a calculators group (7), merged file naming (11), a mode strip variant for text tools (18, only the wording changed). Not verified: screen reader, Firefox, Safari, real phone.

## Organize PDF pages: visual page organiser (2026-12-12, browser only)

Tool id `organize-pdf` (UI in `src/tools/organize/`, state and export in `src/lib/pdf/organize.ts`, thumbnails in `src/lib/pdf/thumbs.ts`). It answers `docs/GAP_ANALYSIS.md` item 10 and the merge-reordering and split issues in `docs/UX_AUDIT.md` (11, 12): pages are pictures, not a typed list.

Interaction model
- Drop one or several PDFs (shared `FileDropzone`; afterwards an "Add PDFs" button, and the grid itself accepts dropped files, marked `data-dropzone` so the global drop guard leaves it alone). Several files form one grid; a small "File 2" badge on each page and a "Files" list (with Remove) say where pages came from.
- Select: click toggles a page, Shift-click selects a range, Select all / none, Odd pages / Even pages. The tile is `role="checkbox"` with a full spoken label ("Page 3 of 12, a.pdf, page 2, turned 90 degrees clockwise").
- Reorder, three ways: (1) drag the handle on a page (touch) or any part of it (mouse); a selected page drags the whole selection; an insertion bar shows the drop place; the page auto-scrolls near the window edge; Escape cancels. (2) Buttons that act on the selection: Move earlier / later / to start / to end. (3) Keyboard on a page: arrow keys, Home and End move focus, Space selects, Ctrl or Cmd + Shift + arrows move the page, Ctrl or Cmd + Shift + Home or End send it to the start or end. Nothing is drag-only.
- Per page (always visible, no hover needed): rotate left, rotate right, delete. Toolbar: Rotate left or right, Duplicate, Delete, Preview, Insert blank page (after the last selected page, size of its neighbour as shown), Undo, Redo (Ctrl or Cmd + Z, Ctrl or Cmd + Shift + Z, Ctrl or Cmd + Y). After a delete there is an inline "Deleted 3 pages. Undo" line.
- Preview: Enter on a page, double-click, or the Preview button; a native modal `<dialog>` (focus trapped by the browser, Escape closes, Left and Right change page, focus returns to the page).
- Announcements: one polite live region carries every change ("Moved page later, now at position 3 of 7", "Undid: Deleted 2 pages"), another carries file loading and drag state. The summary line ("12 pages from 2 files (1 blank)") is plain text, not live, so it does not chatter.
- Honest limits are printed under the grid (see `docs/TOOLS_PDF.md` for the measured behaviour).

Responsive and visual
- Grid: `repeat(auto-fill, minmax(8rem, 1fr))`. Measured: 2 columns at 360 px (no horizontal scroll), 4 at 768 px, 6 at 1280 px (the content column is 64rem wide); the per-page buttons are 44 px tall (about 47 px wide at 360 px) and always visible.
- Cards have a fixed aspect-ratio thumbnail box and a fixed-height button row, so skeletons and finished thumbnails occupy the same space and nothing jumps. A page of any size or rotation is drawn inside the box with CSS container units (`cqw`/`cqh`); rotating applies `transform: rotate()` to the frame at once (a 150 ms transition only under `prefers-reduced-motion: no-preference`) and the real `/Rotate` is written on export. The page frame is a literal white (`#ffffff`) because the dark theme redefines the `white` colour variable.
- Sticky save bar at the bottom (summary and "Download organized PDF"); the toolbar wraps in labelled groups.
- Contrast, computed from the actual token values (script in the test report; asserted in `src/lib/site/contrast.test.ts`), light / dark: page number badge 17.85 / 16.30; file badge text 13.35 / 11.87 and its border 4.34 / 5.71; group labels 10.35 / 12.02; card icons 14.63 / 14.48 (on a selected card 13.44 / 11.92); help text 9.90 / 13.59; selected border and drop bar on the page 6.41 / 7.93; focus ring on a card 6.70 / 7.02 (selected card 6.16 / 5.78); check mark on its blue 8.72; "Blank" text on the page frame 7.58. All meet 4.5:1 for text and 3:1 for non-text. Unselected card borders are decorative (1.42 / 1.95); selection is also shown by the check mark and `aria-checked`.
- Screenshots reviewed: 360, 768 and 1280 px, light and dark, empty state and a loaded grid (blank page, rotated page, selection, two files).

Not verified: a screen-reader pass (NVDA, VoiceOver, TalkBack), Firefox and Safari (the layout uses container query units, supported by current Chrome, Firefox and Safari, but only Chromium was run), real phones (touch drag was exercised with synthetic touch events in Chromium's mobile emulation, not on a device), RTL languages, forced-colours mode.

## Fill PDF form and Edit PDF (UX notes)

- Home "Common jobs" tiles: "Fill PDF form" and "Edit / sign PDF" replaced the Convert image and Resize image tiles.
- Every drag has a keyboard or numeric alternative: tool buttons in a roving-tabindex toolbar, "Place ... on page N" buttons, arrows (1 point, Shift 10), Alt+arrows resize, `[` `]` rotate, Page Up/Down order, Delete, Ctrl+Z/Y/C/V/D, numeric Left/Top/Width/Height/Rotation fields. Changes are announced through one polite live region.
- Touch: the page keeps native scrolling and pinch unless a drawing tool is active; handles have a 40 px hit area; the signature tool opens its dialog directly; on-page form fields use at least 16 px text to prevent iOS zoom.
- No hover-only controls. Form fields are also listed in a side panel so they can be filled without the page view.
- Measured: no horizontal scroll at 360 px, all editor buttons at least 44 px, minimum text contrast 8.82 (light) and 7.57 (dark).

## Match style (eyedropper) in Edit PDF

- Visible "Match style" button next to Text in the toolbar (shortcut M) with its help line; not hover-only. While active, every text run of the pages near the screen gets a visible outline and is a real button; hover and keyboard focus thicken the outline.
- Keyboard: "Pick from page text" (shown with the Text and Match style tools) jumps to the first run of the target page; arrows move between runs, Enter picks, Escape cancels. A polite live region announces "Picked: <font>, 12 pt, bold, colour #1a1a1a", the closest embeddable font and that the colour is estimated.
- "Text style of page N" is a closed `details` list (nothing is read until it is opened) of up to 8 styles with a swatch, the hex value and a "Use" button each.
- The original font name is shown read-only ("Closest match to ..."), together with a statement that it is not the same font.
- Measured: no horizontal scroll at 360 px with the tool and the list open; lowest text contrast in the new panels 13.97 (light) and 16.3 (dark).
