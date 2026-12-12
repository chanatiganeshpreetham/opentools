# Acceptance review: backlog increments 1-9

Reviewer: Product Owner. Date: 2026-12-12. Scope: uncommitted working tree against the checklist in
`docs/PRODUCT_BACKLOG.md` section 7. Read-only review; no application code was changed.

Commands I ran myself: `npx vitest run` (748 passed, 24 files), `npx tsc -b --noEmit` (clean), `npm audit --omit=dev`
(0 vulnerabilities), `node scripts/check-licenses.mjs` (29 production packages, MIT 23, Apache-2.0 2, 0BSD 1,
BlueOak-1.0.0 1, BSD-3 1, ISC 1; matches DEPENDENCIES.md). I did NOT re-run Playwright, pytest, ruff or mypy; the
Builder's figures for those (238 e2e, 87 pytest) are unverified by me. I also did a throw-away
`npm install --package-lock-only` of write-excel-file 4.1.13 in the scratchpad (nothing touched in the repo).

## Overall verdict: ACCEPT WITH FIXES

The work is strong on accuracy and honesty. Most claims are backed by independent oracles (openpyxl, PyYAML, `tomllib`,
`zoneinfo`, GNU `wc`/`sort`, Node OpenSSL, culori, jsQR, RFC vectors), limits are stated, and there are no invented
numbers. The gaps are: several UX items quietly not delivered and not listed as deferred, one main-thread freeze,
XML lacking an independent oracle, and undocumented deploy files.

## Verdict per increment

| # | Increment | Verdict | Why |
|---|-----------|---------|-----|
| 1 | Static catalogue, Home, ToolShell | Accept with fixes | `tools.json` generated with drift check (pytest + CI step), grouped Home, chips, URL state, `/` focus, per-tool structure test, 360 px test, API-down test, no-cross-origin test all exist. UX-9 and UX-14 incomplete (D2, D6). |
| 2 | FileDrop and result panel | Accept | Rejected-file reasons, "start over" returning focus, announcements tested. Cancel only where the work is a worker (documented). |
| 3 | Dark mode, SEO, privacy, saved tools, 404, error boundary | Accept with fixes | Theme before paint via external `theme-init.js` (CSP-safe), WCAG ratio test for both themes, ids-only localStorage with corrupt-JSON tolerance, generated Privacy page. No axe (owner decision, documented). Sitemap only when `SITE_URL` set (documented). |
| 4 | Text tools | Accept | Oracles are real (`wc -w`, `sort -n`, `LC_ALL=C sort` values, chi-square, `matchAll`); ReDoS worker kill tested in e2e. |
| 5 | JWT, timestamp, colour | Accept | RFC 7515 / jwt.io vectors, OpenSSL-signed ES/RS tokens, `alg:none` never valid, `zoneinfo` fixtures, culori dev oracle. |
| 6 | XLSX to CSV, CSV to XLSX | Accept | openpyxl-written fixtures with byte-exact expected CSVs, openpyxl re-read of our output, zip-bomb guard that ignores declared sizes, limits enforced with numbers. write-excel-file pin and workaround justified (see section "Dependencies"). |
| 7 | Remove duplicates | Accept | Brute-force reference on 300 random tables plus conservation. Note: backlog asked for pandas-generated expected files; a brute-force oracle is acceptable but weaker as "independent". |
| 8 | PDF text and page numbers | Accept with fixes | Pixel/position check on rotated pages via pdf.js. No pypdf cross-check for text (backlog asked; D4). Scan detection tested only with blank pages (stated in STATUS). |
| 9 | QR + format converter | Accept with fixes | QR round trip via jsQR, UTF-8 fix, fixed black/white SVG so `dangerouslySetInnerHTML` is safe. XML has no independent oracle (D3). |

## Findings by focus area

1. Accuracy claims: backed. I found no invented ratios or accuracy percentages. "Not verified" lists are honest.
   Weakest oracles: XML (self-consistency only), PDF text (known source strings only), dedupe (own brute force).
2. Dependencies: every licence and transitive tree in DEPENDENCIES.md matches the registry data I read. read-excel-file
   9.3.26 brings saxen, unzipper-esm, worker-f, fflate; Builder scanned the built worker chunk for Node imports/eval.
   **write-excel-file 4.1.1 pin rationale is correct:** 4.1.1 depends only on fflate; 4.1.2+ add `archiver-node`, and my
   audit of 4.1.13 reports 4 moderate minimatch/readdir-glob advisories (`npm audit` exit non-zero). My backlog's
   suggestion of 4.1.13 was wrong about this. The cost is a real library defect (`__proto__`-style strings corrupt
   the file) which is worked around in `src/lib/data/xlsxWrite.ts` with a test that detects when upstream fixes it.
   Acceptable. fast-xml-parser and DOMPurify were not adopted (XML uses `DOMParser`; no HTML sanitising needed).
3. CSP and privacy: CSP unchanged except `try_files $uri $uri.html`; no inline script (theme file is external); no
   `eval`/`new Function` in built chunks per Builder (not re-verified by me). e2e asserts no cross-origin request on Home,
   tool pages and Privacy, and text tools assert no non-GET requests. Only `dangerouslySetInnerHTML` use is the QR SVG,
   built from a boolean matrix with hard-coded colours. No upload path exists for browser tools.
4. UX items: see table below.
5. Docs honesty: good limits sections in TOOLS_TEXT/DATA/DEVELOPER. Misses: D1, D2, D5, D7.

### UX-1..UX-15 status
| ID | Status |
|----|--------|
| UX-1 static catalogue | Delivered (drift check in pytest and CI). |
| UX-2 grouped Home, planned under "Coming later" | Delivered. |
| UX-3 chips, keyword search, URL state, `/`, live count | Delivered. |
| UX-4 ToolShell | Delivered (structure test per tool). |
| UX-5 FileDrop | Delivered in part (shared dropzone changes in `tools/shared.tsx`; confirm all tools use it). |
| UX-6 result panel, start over | Delivered; Cancel only for worker tools. |
| UX-7 dark mode | Delivered. |
| UX-8 favourites and recent | Delivered. |
| **UX-9 shortcuts** | **Only `/` delivered.** No `?` dialog, no Ctrl/Cmd+Enter, no `g h`, no Escape-cancel. Not listed as deferred. |
| UX-10 mobile | Delivered (360 px tests). |
| UX-11 SEO | Delivered (title/description limits, per-tool stubs). |
| UX-12 Privacy generated | Delivered. |
| UX-13 error/empty states | Delivered (404, boundary, noscript, API down for server tool). |
| **UX-14 footer links** | Footer has only Privacy. Source, Licence and Third-party notices links missing. Not listed as deferred. |
| **UX-15 workers** | Only data tools and regex run in workers. pdf-lib, image batch and diff remain on the main thread. Partly documented for PDF. |

## Ranked defects

1. **D1 (medium-high): text diff freezes the tab for about 22 s on 2,500 lines** (Builder's own known-issues note) and the
   e2e timeout was raised to 120 s to hide it. `frontend/src/lib/dev/diff.ts` (algorithm) and
   `frontend/src/tools/dev/TextDiff.tsx`. Fix: Myers O(ND) or common prefix/suffix trimming plus a worker, and a size
   cap with a clear message; restore the e2e timeout to a normal value.
2. **D2 (medium): UX-9 largely undelivered and undocumented as deferred.** `frontend/src/pages/Home.tsx:56-62` handles only
   `/`. Either add the `?` dialog and Ctrl/Cmd+Enter or add a "Deferred" line in `docs/SITE_UX.md`.
3. **D3 (medium): XML conversion has no independent oracle.** `frontend/src/lib/convert/formats.ts` (parse/write XML,
   roughly lines 197-303); `frontend/scripts/verify_formats_with_python.py` covers YAML/TOML only. The 200-tree round
   trip is self-consistency. Add Python `xml.etree`/`lxml` comparison for the same cases. Also the DOMParser path is only
   tested for `<!ENTITY` rejection; add a test for a `<!DOCTYPE>` with an external SYSTEM id and with very deep nesting
   (depth cap claimed for JSON/YAML; confirm for XML).
4. **D4 (medium-low): PDF text extraction lacks the cross-check the backlog required** (pypdf `extract_text` word-set
   equality on the same fixtures). `frontend/src/lib/pdf/text.test.ts`, `frontend/e2e/pdf-text.spec.ts`. Scan
   detection should be tried on one real image-only PDF, not only blank pages (already listed as unverified; keep it listed).
5. **D5 (medium-low): `docs/PROJECT_STATUS.md` header still says "Current phase: Phase 4"** (line 3) while the status line
   says increments 1-9 are done. Update. Also it says Phase 5 "NOT started" nowhere now, but ROADMAP.md still lists Phase 5
   scope without marking what was delivered.
6. **D6 (low): footer lacks Source/Licence/Third-party notices** (`frontend/src/components/Layout.tsx`, footer block). Add
   links once a public repo URL exists; at minimum an MIT licence and notices page.
7. **D7 (low-medium): undocumented and unreviewed new files `deploy.sh` and `docker-compose.prod.yml`** (and `.gitattributes`)
   are in the tree but not mentioned in PROJECT_STATUS or any doc. `docker-compose.prod.yml` looks hardened (read-only
   rootfs, cap_drop, localhost bind), but CLAUDE.md says no deployment work without explicit instruction and Phase 6
   owns it. Confirm with the maintainer that they asked for these; document them; do not run `deploy.sh`.
8. **D8 (low): qrcode-generator ships no LICENSE file.** MIT grant is in the source header only; jsqr's LICENSE names no
   copyright holder. Both are already noted in DEPENDENCIES.md; the notice text must go in `THIRD_PARTY_NOTICES.md` before
   any release (Builder says compiled licence texts are still outstanding).
9. **D9 (low): number cells in XLSX output use JavaScript's shortest representation** and dedupe for `.xlsx` is
   values-only; both documented. No action beyond keeping the on-page limits text visible.
10. **D10 (low): jsQR is unmaintained upstream (2019).** Documented. Plan a replacement (zxing-wasm) only if real-photo QR
    reading proves unreliable; there is no measurement of reading accuracy on photographs (only generated and degraded
    images), so the UI must not imply camera-quality reliability.

No critical or security-blocking defect found. No unlicensed or unlisted dependency found.

## What the Builder should fix next (in order)
1. D1: make the diff fast or bounded, then lower the e2e timeout back.
2. D2 and D6: finish UX-9 and UX-14, or write them into `docs/SITE_UX.md` as deferred with a reason.
3. D3 and D4: add the independent XML (Python) oracle and the pypdf text cross-check; extend hostile-XML tests.
4. D5 and D7: correct the PROJECT_STATUS header; document `deploy.sh`, `docker-compose.prod.yml`, `.gitattributes` or
   remove them if not requested.
5. D8: add licence texts to `THIRD_PARTY_NOTICES.md`.
6. Then proceed to increment 10+ per the backlog: the invoice generator is blocked on the font decision (owner chose no
   fonts); proceed instead with spreadsheet batch B (DATA-4..7), PDF metadata (PDF-4) and developer batch B
   (HMAC, number base, cron, diff improvements), keeping the same oracle discipline. Do not re-run the Playwright
   suite only on `vite preview`; also run it once against the nginx build when Docker is available, to exercise the real
   CSP (still listed as unverified).


## Resolved (Builder, 2026-12-12)
- D1 text diff "freezes for 2,500 lines": the premise was wrong. Measured: the algorithm refuses a 2,500-line total rewrite in
  36 ms (141 ms worst case inside the 2,000-edit cap, 100,000 lines), 59 ms in the browser. The 12-22 s was Playwright's
  `fill()` of a 2,500-line textarea. The e2e tests now paste natively, the 120 s timeout is gone, and a 20,000-line diff
  with 500 changes is also tested (renders under 5 s, exact counts). No Worker was needed (see `docs/SITE_UX.md`).
- D2 shortcuts (UX-9): `?` dialog, `g` then `h`, Escape, plus the existing `/`; Ctrl/Cmd+Enter and Escape-to-cancel are listed
  as deferred with reasons in `docs/SITE_UX.md`. UX-15 (workers): listed in SITE_UX.md as partly delivered (spreadsheets,
  regex) and partly deferred (pdf-lib, images).
- D3 XML: Python ElementTree oracle over 24 samples, 0 mismatches (`verify_xml_with_python.py`); 10 hostile-input tests;
  depth cap of 200 levels added to all converters (deep input previously risked a stack overflow).
- D4 PDF text: pypdf word-set cross-check, 6 PDFs / 12 pages, 0 mismatches; a real image-only PDF is reported as no text.
  Still unverified: real scanner output.
- D5 stale status: `PROJECT_STATUS.md` header and the stale diff known-issue corrected; ROADMAP progress note updated.
- D6 footer: Privacy, About and licences (MIT text, every direct runtime library with licence, drift-tested against
  package.json) and a shortcuts button. A "Source" link is deferred until a public repository URL exists.
- D7 deploy files: documented in README and `docs/ARCHITECTURE.md` from reading them; not run, not modified.
- D8 licence texts: full texts for qrcode-generator (MIT, from its source header) and jsqr (Apache-2.0, unmodified file) added to
  `THIRD_PARTY_NOTICES.md`; jsqr's copyright holder is still unconfirmed.
- Beyond the defects (as instructed): spreadsheet batch B (5 tools), PDF metadata, HMAC, number base, password generator,
  cron explainer, word-level diff. Details and oracle results in TOOLS_DATA.md, TOOLS_PDF.md, TOOLS_DEVELOPER.md.
