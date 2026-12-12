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
