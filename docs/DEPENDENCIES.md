# OpenTools — Dependency and License Decisions

Policy: see `CLAUDE.md` §6. Every dependency requires an exact pinned version, direct and transitive license
inspection, native-binary/bundled-asset review, and a row here **before** installation.

**Status (Phase 1):** foundation dependencies are installed. Their licenses below come from installed package
metadata, checked by `backend/scripts/check_licenses.py` and `frontend/scripts/check-licenses.mjs`. Metadata is
not a legal review; bundled notice files were not individually read. Phase 2+ rows remain unverified candidates.

## Installed (Phase 1)

**Backend runtime** (direct pins in `backend/requirements.txt`; 17 packages in the closure, all permissive):
fastapi 0.167.0 (MIT), uvicorn 0.56.0 (BSD-3), pydantic 2.14.4 (MIT), pydantic-settings 2.16.4 (MIT).
Transitive: starlette (BSD-3), anyio (MIT), click (BSD-3), h11 (MIT), idna (BSD-3), python-dotenv (BSD-3),
typing-extensions (PSF-2.0), opentelemetry-api (Apache-2.0), pydantic-core, annotated-types, annotated-doc,
typing-inspection (MIT). Transitive versions are not yet locked (see PROJECT_STATUS known issues).

**Backend dev** (`backend/requirements-dev.txt`): pytest 9.2.0, pytest-cov 7.1.0, httpx 0.29.0, ruff 0.17.7,
mypy 2.4.1, pip-audit 2.10.1, pip-licenses 6.0.1. Dev-only transitive packages include **MPL-2.0** components
(certifi, pathspec). They are not shipped in runtime images, so no distribution obligation arises from them.

**Frontend runtime** (9 packages, all MIT per metadata): react 19.3.1, react-dom 19.3.1,
react-router-dom 7.18.7 and transitives.

**Frontend dev (not shipped):** vite 8.4, @vitejs/plugin-react, typescript 5.9.3 (Apache-2.0; held below 7
because typescript-eslint and openapi-typescript peer ranges do not accept TS 7), tailwindcss 4.3 +
@tailwindcss/vite, vitest 5, jsdom, @testing-library/*, eslint 10, typescript-eslint, eslint-plugin-react-hooks,
prettier, @playwright/test (Apache-2.0; downloads browser binaries separately), openapi-typescript.
`npm audit`: 0 vulnerabilities. Exact versions are in `frontend/package-lock.json`.

**Container base images (not pulled or verified):** python:3.12-slim, node:24-slim,
nginxinc/nginx-unprivileged. Their OS packages carry their own licenses (including GPL components); review
before any public image distribution.

**Rejected:** license-checker-rseidelsohn (moderate advisories in transitive glob/minimatch) — replaced by an
in-repo script.

## Added in Phase 2 (license metadata checked 2026-12-11)
| Package | Version | License | Notes |
|---------|---------|---------|-------|
| pypdf | 7.3.1 | BSD-3-Clause | Backend runtime, pure Python. Its AES support needs the optional `cryptography` package, which is deliberately NOT installed (encrypted PDFs are rejected instead). |
| @cantoo/pdf-lib | 2.11.1 | MIT | Maintained fork of pdf-lib (upstream pdf-lib 1.17.1 has had no release since 2022). Brings tslib, culori, fflate, node-html-better-parser (permissive per `npm run licenses`). |
| pdfjs-dist | 6.5.438 | Apache-2.0 | Rendering. Worker, cmaps, standard fonts, wasm and ICC profiles are served from our own origin. Bundled font/ICC data licenses were NOT individually reviewed; do so before public release. |
| fflate | 0.8.4 | MIT | ZIP creation. |
Frontend runtime is now 18 packages (MIT 16, 0BSD 1, Apache-2.0 1); backend runtime 18 packages, all permissive.

## Added in the UX / text / data / PDF-text / QR / format increments (checked 2026-12-12)
Each package's own `package.json` and LICENSE were read (including transitive dependencies); exact versions pinned
with `--ignore-scripts`; `node scripts/check-licenses.mjs` and `npm audit --omit=dev` re-run (29 production
packages: MIT 23, ISC 1, BSD-3-Clause 1, Apache-2.0 2, 0BSD 1, BlueOak-1.0.0 1; 0 vulnerabilities).

| Package | Version | License | Used for | Notes |
|---------|---------|---------|----------|-------|
| read-excel-file | 9.3.26 | MIT | Read `.xlsx` (browser) | Imported as `read-excel-file/universal-single-thread`. Transitive: fflate (MIT), saxen 11.2.0 (MIT), unzipper-esm 0.13.3 (MIT), worker-f 0.1.26 (MIT); unzipper-esm brings node-int64 0.4.0 (MIT) and graceful-fs 4.2.12 (BlueOak-1.0.0, permissive, already on the allowlist). The built worker chunk was scanned: no `node:` imports, no `require` of Node modules, no `eval`/`new Function`. |
| write-excel-file | **4.1.1** | MIT | Write `.xlsx` (browser) | Only dependency: fflate. **Deliberately not the newest.** 4.1.2 and later depend on archiver-node, which pulls minimatch/readdir-glob versions with open advisories, so `npm audit --omit=dev` would fail. The backlog suggested 4.1.13; 4.1.1 was chosen for a clean audit. Known defect worked around (prototype-named strings): see `docs/TOOLS_DATA.md`. Re-evaluate when archiver-node's tree is clean. |
| qrcode-generator | 2.0.4 | MIT (Kazuhiko Arase, header and package metadata) | QR generation | No dependencies. No LICENSE file ships in the package; the MIT grant is in the source header and `package.json`. Add the notice text to `THIRD_PARTY_NOTICES.md` before release. |
| jsqr | 1.4.0 | Apache-2.0 | QR reading from images | No dependencies. The upstream project is unmaintained (last release 2019); it has no known advisories in `npm audit`. Apache-2.0 requires keeping the license text and notices on redistribution. |
| cronstrue | 3.67.0 | MIT | Cron explanation in English | No dependencies. The English-only entry is used; the cron tool chunk is about 129 kB (measured). Reviewed 2026-12-12: LICENSE present, no `eval` or `new Function` in the built chunks. |
| cron-parser | 5.10.7 | MIT | Next cron run times in a chosen IANA zone | One dependency: luxon 3.7.2 (MIT, LICENSE.md present). Reviewed 2026-12-12; `npm audit --omit=dev`: 0 vulnerabilities. Known limitation: returns fewer runs across half-hour DST zones such as Australia/Lord_Howe (the tool says so). |
| yaml | 2.9.1 | ISC | YAML parse/write | No dependencies. No `eval`. |
| smol-toml | 1.9.1 | BSD-3-Clause | TOML parse/write | No dependencies. Refuses integers it cannot represent exactly. |
| @cantoo/fontkit | 2.0.12 | MIT | Font parser/subsetter that pdf-lib needs to embed a custom font (Noto Sans) in PDFs made by Fill PDF form and Edit PDF. **Lazy chunk**, loaded on first font use. Transitive: brotli 1.3.3 (MIT), dfa 1.2.0 (MIT), restructure 3.0.2 (MIT), base64-js 1.5.1 (MIT); brotli and dfa ship no licence file, the licence is declared in package.json and the readme (read 2026-12-12). Installed with `--ignore-scripts`. |
| @fontsource/noto-sans | 5.3.1 | OFL-1.1 | **Dev only.** Source of the Noto Sans WOFF files, copied at build by `scripts/copy-fonts.mjs` to `/fonts/noto-sans/` (with `OFL.txt`) and verified against `scripts/font-manifest.json` (SHA-256) by `scripts/check-font-assets.mjs` (`npm run check:fonts`). The OFL-1.1 allowance is scoped to this font package only; it is not in the production allowlist of `check-licenses.mjs`. No Reserved Font Name; fsType 0. See `THIRD_PARTY_NOTICES.md`. Not legal advice. |
| culori | 4.0.2 | MIT | **Dev only** (test oracle for colour conversion) | Not shipped. Already in the tree through @cantoo/pdf-lib. |

Dev-only Python tools used as independent test oracles and NOT added to `requirements*.txt` or shipped:
openpyxl 3.1.5 (MIT; generates and re-reads spreadsheet fixtures) and PyYAML 6.0.4 (MIT; YAML 1.1 reader). Install them
by hand to re-run `frontend/scripts/make_xlsx_fixtures.py`, `verify_xlsx_with_openpyxl.py` and
`verify_formats_with_python.py`.

**DOMPurify: not adopted.** The maintainer allowed it (electing Apache-2.0 from its MPL-2.0/Apache-2.0 dual licence), but
no feature needed it: the only HTML generated is the QR SVG, built from a boolean matrix and never from user text.
If it is adopted later, record the Apache-2.0 election here.

No new backend (Python) runtime dependency was added in these increments.

## Candidates for later phases (unverified)
| Phase | Package | Purpose | Expected license | Gate status |
|-------|---------|---------|------------------|-------------|
| 2 | qpdf | structural optimization | Apache-2.0 | superseded: adopted for protect-pdf / unlock-pdf, see below |
| 2 | pypdfium2 | PDF rendering | review bundled PDFium notices | unverified |
| 3 | Pillow | images | MIT-CMU (HPND) | not adopted: Phase 3 is browser-only, no new dependency |
| 5 | openpyxl, pandas | spreadsheets | MIT / BSD-3 | not adopted: spreadsheet tools run in the browser; openpyxl is a dev-only oracle |
| 5 | PaddleOCR | OCR | Apache-2.0 code; **model weights audited separately** | deferred |

## Excluded by default
PyMuPDF (AGPL/commercial), Ghostscript (AGPL/commercial), FFmpeg (defer until build/obligations reviewed), any
paid API, proprietary SDK, hosted AI endpoint or commercial-key service. Adopting any requires an explicit
maintainer legal decision.

## Process
1. Pin the exact version; commit the lockfile (`package-lock.json`; Python lock file still to add).
2. Run the license inventories (including transitive dependencies) against the allowlist
   (MIT, BSD, Apache-2.0, ISC, HPND/MIT-CMU, PSF, 0BSD, CC0, Unlicense). Anything else is reported and decided.
3. Check native wheels/binaries and bundled fonts/data.
4. Record the decision here, update `THIRD_PARTY_NOTICES.md`, regenerate the SBOM.

## Dev-only oracle decisions (2026-12-12)
- Python `croniter` 6.0.0 (MIT) was installed locally to generate cron expectations and then REJECTED as an oracle: it returned
  wrong instants across daylight-saving changes. It is not in any requirements file. The committed fixtures come from a
  stdlib-only brute-force reference (`frontend/scripts/gen_cron_fixtures.py`).
- Python `pypdf` (already a backend dev dependency) is used for the PDF text and PDF metadata cross-checks.
- GNU `diff --minimal` (diffutils 3.12, run locally, not shipped) checks that the line diff is minimal.

## Phase 6 additions (2026-12-12)
- `marked` 18.4.1: MIT, no dependencies (Markdown parser).
- `dompurify` 3.5.1: licence expression `MPL-2.0 OR Apache-2.0`; the project elects Apache-2.0 (owner decision). No runtime dependencies.
  The Markdown preview sanitises with an allowlist (no SVG/MathML, forms, styles, event handlers, remote images, unsafe URL schemes).
- Dev-only oracle: Python `markdown-it-py` 3.0.0 (MIT) was used locally to generate Markdown reference HTML; it is not in any requirements file.
- Licence texts for runtime dependencies are generated into `DEPENDENCY_LICENSES/` (`npm run licence-texts`; CI runs `--check`). One package
  (qrcode-generator) ships no licence file, so its text is kept in `THIRD_PARTY_NOTICES.md`.

## Dev-only oracles used for batch C (2026-12-12; not shipped, not in requirements files)
- Pillow 13.0.0 (MIT-CMU): rotate/flip pixel oracle and ICO writer reference.
- jsonpath-rfc9535 2.2.0 (MIT): JSONPath reference. jsonpatch 1.48 and jsonpointer 3.12 (BSD-3-Clause): RFC 6902 reference.
- markdown-it-py 3.0.0 (MIT): Markdown reference.
No new runtime dependencies were added for the PDF crop/split, image rotate/flip, favicon, JSON and CSV statistics tools.

Batch D (HTML entities, Unicode inspector, file checksum, PDF watermark, loan calculator, image watermark, EXIF viewer, palette): no new
runtime dependencies. Shipped data assets: `entities.table.json` and `charrefs.json` (WHATWG named character references, generated from
Python `html.entities`; no code). Dev-only oracles used: Python standard library (`html`, `unicodedata`, `decimal`, `fractions`,
`hashlib`) and Pillow 13.0.0 (MIT-CMU, already listed); none in requirements files.

## Protect PDF / Unlock PDF (2026-12-12)
| Component | Version | License | Used for | Notes |
|-----------|---------|---------|----------|-------|
| python-multipart | 0.0.34 (pinned in `backend/requirements.txt`) | Apache-2.0 (installed package metadata `License-Expression: Apache-2.0`; `LICENSE.txt` in the wheel is the Apache License 2.0 text) | Streaming `multipart/form-data` parser for the password and file fields | No dependencies of its own. Only `MultipartParser` and `parse_options_header` are used, on a body already read under the size limit; nothing is spooled to disk outside the job directory. |
| qpdf (Debian package, command line) | Whatever the `python:3.12-slim` apt repository provides (Debian 12 "bookworm" is expected to ship 11.3.0; **not verified**, Docker is not installed on the dev machine and the image was not built) | Apache-2.0 for qpdf 11.x per upstream; **the Debian `/usr/share/doc/qpdf/copyright` file was not read** | AES-256 encryption and decryption, integrity checks | Installed with `apt-get install --no-install-recommends qpdf`, apt lists removed, `qpdf --version` run at build time. Not a Python dependency. It links `libqpdf` and shared libraries (zlib, libjpeg, libgnutls or openssl depending on the Debian build); their licences and versions have NOT been reviewed. To do before release: build the image, record `qpdf --version`, `dpkg -L`/`ldd` output and the copyright file here and in THIRD_PARTY_NOTICES.md, and pin the version if a reproducible build is required. |
| cryptography | 51.0.1 | Apache-2.0 OR BSD-3-Clause | **Test-only** oracle so pypdf can read AES-encrypted fixtures and the fake qpdf can run | Installed in CI by an explicit step and locally by hand. Deliberately NOT in `requirements.txt` or `requirements-dev.txt`, so it never reaches the runtime image. Pulls cffi (MIT-0), pycparser (BSD-3-Clause) in the test environment only. |

qpdf is the only encryption engine in production: pypdf cannot write AES without `cryptography`, which stays out of the runtime image.

## HTML to Markdown, Markdown to PDF (2026-12-13)

| Package | Version | License | Used for | Notes |
|---------|---------|---------|----------|-------|
| turndown | 7.2.5 | MIT | HTML to Markdown (lazy chunk) | LICENSE read: Copyright (c) 2017 Dom Christie. Only dependency: `@mixmark-io/domino` ^2.2.0 (`(BSD-2-Clause AND MIT)`, Mozilla Foundation). turndown's `browser` field maps the entry to `lib/turndown.browser.es.js` and sets `@mixmark-io/domino` to `false`, so domino is installed but not bundled; the browser build uses the page's own DOMParser. Installed with `--ignore-scripts`, exact pin. |
| turndown-plugin-gfm | 1.0.2 | MIT | Markdown tables and strikethrough | LICENSE read: Copyright (c) 2017 Dom Christie. No dependencies. Old (2019) and untyped (local `declare module`). Its limits (no header-less tables, merged cells, one-line cells, single-tilde strikethrough) are handled or reported by our code, see `docs/TOOLS_TEXT.md`. |
| @types/turndown | 5.0.6 | MIT | **Dev only** (types) | Not shipped. |

- `npm run licenses` after the install: 43 production packages, all permissive. `npm audit --omit=dev`: 0 vulnerabilities.
- Markdown to PDF adds no package: it uses `marked` (lexer only, nothing is rendered to HTML), `@cantoo/pdf-lib`, `@cantoo/fontkit` and the Noto Sans files already approved. Dev-only oracles, not part of the project: Python `pypdf`, `pypdfium2` and `markdown-it-py` (MIT) in `frontend/scripts/verify_*.py`.
