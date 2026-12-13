# Licences and dependency inventory

Basis: installed packages read on 2026-12-13 at commit `dfa4b9f`. Licence values are what each package declares in its
own metadata (`package.json` or Python `METADATA`). **That is not a legal review.** Notice files inside packages were not
individually read except where `docs/DEPENDENCIES.md` says so. Nothing here is legal advice.

Legend: **active** = imported by shipped code; **indirect** = pulled in by another package; **build-time** = used to build,
test or check, not shipped; **not adopted** = mentioned or tried, not in the code.

## 1. Summary

- All 40 production npm packages (direct plus transitive) pass the repo's own checker (`npm run licenses`, run today):
  MIT 33, 0BSD 1, Apache-2.0 2, BlueOak-1.0.0 1, BSD-3-Clause 1, ISC 1, and one dual licence `(MPL-2.0 OR Apache-2.0)`
  (`dompurify`).
- **No GPL, LGPL or AGPL package is in the application code.** Commercial-use obligations are limited to the usual
  attribution and notice duties of MIT, BSD, ISC and Apache-2.0.
- **No paid service, hosted API, SDK key or account is required.** The backend makes no outbound network calls. The frontend
  loads no third-party scripts, fonts or images at runtime (pdf.js assets and Noto Sans are served from our own origin).
- Items that need attention before calling the licence position closed are in section 6.

## 2. Frontend runtime dependencies (shipped to users)

| Package | Installed | Licence | Status | Used in | Notes |
| --- | --- | --- | --- | --- | --- |
| react | 19.3.1 | MIT | active | whole UI | |
| react-dom | 19.3.1 | MIT | active | `src/main.tsx` | |
| react-router-dom | 7.18.7 | MIT | active | `src/App.tsx`, components | |
| @cantoo/pdf-lib | 2.11.1 | MIT | active | `lib/pdf/**` (44 files) | Maintained fork of pdf-lib. [Documented] upstream pdf-lib 1.17.1 has had no release since 2022. |
| @cantoo/fontkit | 2.0.12 | MIT | active, lazy chunk | `lib/pdf/fonts/fontService.ts` | Needed by pdf-lib to embed a custom font. Its dependencies `brotli` 1.3.3, `dfa` 1.2.0 (both MIT) ship no licence file; MIT is declared in their `package.json` and readme. |
| pdfjs-dist | 6.5.438 | Apache-2.0 | active | `lib/pdf/pdfjsDoc.ts`, `render.ts`, `thumbs.ts` and others | Bundled font, ICC and cmap data licences were **not individually reviewed** [Documented]. |
| fflate | 0.8.4 | MIT | active | `lib/zip.ts`, `lib/data/*` | |
| read-excel-file | 9.3.26 | MIT | active | `lib/data/xlsxRead.ts` | Transitive: saxen 11.2.0, unzipper-esm 0.13.3, worker-f 0.1.26 (MIT), graceful-fs 4.2.12 (BlueOak-1.0.0, permissive). |
| write-excel-file | 4.1.1 | MIT | active | `lib/data/xlsxWrite.ts` | Pinned below newer releases on purpose (section 5). |
| yaml | 2.9.1 | ISC | active | `lib/convert/formats.ts` | |
| smol-toml | 1.9.1 | BSD-3-Clause | active | `lib/convert/formats.ts` | |
| marked | 18.4.1 | MIT | active | `lib/dev/markdown.ts` | |
| dompurify | 3.5.1 | `MPL-2.0 OR Apache-2.0` | active | `lib/dev/markdown.ts` | **Dual licence.** The project elects Apache-2.0 [Documented, owner decision]. |
| cron-parser | 5.10.7 | MIT | active | `lib/dev/cron.ts` | Transitive: luxon 3.7.2 (MIT). |
| cronstrue | 3.67.0 | MIT | active | `lib/dev/cron.ts` | |
| qrcode-generator | 2.0.4 | MIT | active | `lib/qr/qr.ts` | No licence file ships; the MIT grant is in the source header and `package.json`. Its notice text is kept in `THIRD_PARTY_NOTICES.md`. |
| jsqr | 1.4.0 | Apache-2.0 | active | `lib/qr/qr.ts` | Upstream last released in 2019 (maintenance risk, no known advisory today). |

Other indirect runtime packages seen in the tree: tslib 2.9.1 (0BSD), node-html-better-parser 1.5.9 (MIT),
restructure 3.0.2 (MIT), base64-js 1.5.1 (MIT), and `culori` (MIT, a transitive dependency of pdf-lib).

## 3. Frontend build, test and check tools (not shipped)

| Package | Installed or range | Licence | Purpose |
| --- | --- | --- | --- |
| vite | 8.4.2 | MIT | bundler and dev server |
| @vitejs/plugin-react | 6.3.1 | MIT | React transform |
| tailwindcss, @tailwindcss/vite | 4.3.5 | MIT | styling at build time |
| typescript | 5.9.3 | Apache-2.0 | type-checking (held below 7 because tool peer ranges reject it) [Documented] |
| vitest | 5.1.2 | MIT | unit tests |
| jsdom | 31.2.0 | MIT | DOM for unit tests |
| @testing-library/react, jest-dom, user-event | 16.3.3, 8.0.0, 14.6.15 | MIT | component tests |
| @playwright/test | 1.66.0 | Apache-2.0 | end-to-end tests (downloads browser binaries separately) |
| eslint, @eslint/js | 10.16.0, 10.0.1 | MIT | lint |
| typescript-eslint, eslint-plugin-react-hooks, globals | 8.75.0, 7.1.1, 17.15.0 | MIT | lint rules |
| prettier | 3.10.2 | MIT | formatting |
| openapi-typescript | 7.13.0 | MIT | generates `src/api/schema.d.ts` from `backend/openapi.json` |
| @types/node, @types/react, @types/react-dom | 26.6.12, 19.3.3, 19.3.0 | MIT | type definitions |
| culori | 4.0.2 | MIT | test oracle for colour conversion (`lib/dev/color.test.ts`) |
| **@fontsource/noto-sans** | 5.3.1 | **OFL-1.1** | source of the Noto Sans font files copied at build time |

## 4. Backend dependencies

Runtime (`backend/requirements.txt`, all pinned exactly):

| Package | Installed | Licence | Status | Used in |
| --- | --- | --- | --- | --- |
| fastapi | 0.167.0 | MIT | active | `app/main.py`, `app/api/*` |
| uvicorn | 0.56.0 | BSD-3-Clause | active (process entry point) | `backend/Dockerfile` `CMD` |
| pydantic | 2.14.4 | MIT | active | `app/registry/models.py`, `app/core/*` |
| pydantic-settings | 2.16.4 | MIT | active | `app/core/config.py` |
| pypdf | 7.3.1 | BSD-3-Clause | active (one tool) | `app/tools/pdf/optimize.py` |
| python-multipart | 0.0.34 | Apache-2.0 | active | `app/tools/pdf/form.py` |
| starlette | 1.10.0 | BSD-3-Clause | indirect, also imported directly | `app/core/headers.py`, `middleware.py`, `ratelimit.py`, `errors.py` |
| anyio, h11, annotated-types, typing-inspection, pydantic-core | 4.16.0, 0.16.0, 0.8.0, 0.4.5, 2.50.5 | MIT | indirect | |
| click, idna, python-dotenv | 8.5.1, 3.22, 1.2.4 | BSD-3-Clause | indirect | |
| typing-extensions | 4.16.0 | PSF-2.0 | indirect | |

Transitive Python versions are **not locked**; only the direct pins are. The full generated licence text is in
`DEPENDENCY_LICENSES/python-runtime.md`.

Native binary in the runtime image: **qpdf**, installed with `apt-get install --no-install-recommends qpdf` in
`backend/Dockerfile`. Upstream qpdf 11.x is Apache-2.0, but the Debian copyright file and the licences of the libraries
it links were **not read**, and the installed version was **not verified** (Docker is not installed on the dev machine)
[Documented in `docs/DEPENDENCIES.md`].

Backend dev and test (`backend/requirements-dev.txt`, not shipped): pytest 9.2.0 (MIT), pytest-cov 7.1.0 (MIT),
httpx 0.29.0 (BSD-3-Clause), ruff 0.17.7 (MIT), mypy 2.4.1 (MIT), pip-audit 2.10.1 (Apache Software License per
classifier), pip-licenses 6.0.1 (MIT). Dev-only transitive packages include MPL-2.0 components (certifi, pathspec); they are
not in the runtime image [Documented].

Test-only, installed by an explicit CI step and **not** in any requirements file: `cryptography` 51.0.1
(`Apache-2.0 OR BSD-3-Clause`), so pypdf can read AES-encrypted test fixtures.

Base images: `python:3.12-slim`, `node:24-slim` (build stage only), `nginxinc/nginx-unprivileged:stable-alpine`. They contain
operating-system packages with their own licences, some GPL. Review before distributing images publicly [Documented].

## 5. Choices made because of licences or advisories

| Decision | Why | Source |
| --- | --- | --- |
| PyMuPDF, Ghostscript not used | AGPL or commercial licensing needs a deliberate legal decision | `CLAUDE.md` section 6 |
| FFmpeg not used | exact build and LGPL/GPL obligations need review first | `CLAUDE.md` section 6 |
| `cryptography` kept out of the runtime image | pypdf's AES support is optional; qpdf does the encryption instead | `docs/DEPENDENCIES.md` |
| `write-excel-file` pinned at 4.1.1 | 4.1.2 and later depend on `archiver-node`, whose tree has open advisories, so `npm audit --omit=dev` would fail | `docs/DEPENDENCIES.md` |
| `croniter` rejected as a test oracle | it returned wrong instants across daylight-saving changes (never shipped) | `docs/DEPENDENCIES.md` |
| `license-checker-rseidelsohn` rejected | moderate advisories in transitive packages; replaced by `frontend/scripts/check-licenses.mjs` | `docs/DEPENDENCIES.md` |
| DOMPurify allowed under Apache-2.0 | dual licence; owner elected Apache-2.0 | `docs/DEPENDENCIES.md` |
| OFL-1.1 allowed for the Noto Sans package only | it is dev-only and not in the production allowlist of the licence checker | `docs/DEPENDENCIES.md` |

## 6. Open items and inconsistencies found while writing this

1. **`docs/DEPENDENCIES.md` contradicts itself on DOMPurify.** One paragraph says "DOMPurify: not adopted"; a later section
   says `dompurify` 3.5.1 was added in Phase 6, and the code imports it (`lib/dev/markdown.ts`). The code is right; the
   older paragraph is stale. Not edited here because this task only adds files under `docs/technical/`.
2. **Package counts in `docs/DEPENDENCIES.md` are out of date.** It says 29 production packages; the checker reports 40 today.
3. **qpdf is unverified in the image** (version, Debian copyright, linked libraries). A release should record
   `qpdf --version`, `dpkg -L qpdf` and the copyright file.
4. **Python transitive dependencies are not locked**, so a rebuild can pick different versions.
5. **pdf.js bundled data** (fonts, cmaps, ICC profiles) was not individually reviewed.
6. **jsqr is unmaintained** (last release 2019). No advisory today. The replacement cost is low because it is used in one file.
7. **Apache-2.0 duties** apply to `pdfjs-dist`, `jsqr`, `python-multipart`, TypeScript and Playwright: keep licence text and
   notices on redistribution. `THIRD_PARTY_NOTICES.md` and `DEPENDENCY_LICENSES/` exist for this.
8. **Unused or duplicate dependencies:** none found among direct runtime dependencies; each is imported by shipped code
   (checked by search). `pypdf` is replaceable (see `feature-library-mapping.md`, section 9).
9. **Unverified here:** the licence of every transitive package not listed above, the generated SBOM files (CI produces them as
   artifacts; I did not download them), and whether CI is currently green (`gh` is not installed on this machine).

## 7. Hosted services and proprietary APIs

None are used. For completeness, the third-party services that touch the product are infrastructure, not code dependencies:
the server host, the domain registrar's DNS, the TLS certificate authority used by certbot (I did not check which one), and GitHub for the
repository and CI. None of them receive document contents.
