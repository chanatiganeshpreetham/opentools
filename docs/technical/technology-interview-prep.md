# Technology interview preparation

Answers are written to be said out loud. Each one separates what is **documented** in the repo from what is my
**assessment**; in an interview, say which is which. Do not claim reasons the project never recorded.

Numbers I use here come from the repo: 86 tools (83 browser, 3 backend), 40 production npm packages, Vitest 1,469 tests at the last
recorded run, Home entry about 107 KB gzipped. Say "at the last run I recorded" rather than quoting them as permanent.

---

## 1. Architecture

**Q: In one minute, how is OpenTools built?**
It is a modular monolith. A React and TypeScript single-page app is built by Vite into static files and served by Nginx. A small
FastAPI service sits behind it, but only three of our 86 tools use it: Compress PDF, Protect PDF and Unlock PDF. The other 83 run
entirely in the browser, so the file never leaves the user's device. There is no database, no accounts and no third-party API.
The tool list lives in one Python registry, and the frontend list and the TypeScript API types are generated from it.

**Q: Why mostly in the browser?**
It is a stated product promise in our `CLAUDE.md`: prefer local processing, use the backend only when it is genuinely needed. For users,
that means private by construction. For us, it means we do not pay to process files and do not have to defend a large upload surface. The
cost is that heavy work runs on the user's device, so a very large PDF can freeze a tab, and we have only two Web Workers today.

**Q: Why not microservices, a queue or a database?**
Three server tools do not justify them. The architecture document says state is short-lived temp files and in-process execution,
and a process pool or queue only if measured load demands it. A job gets its own directory, runs in a spawned process with a timeout,
and is deleted when it ends, with a cleanup task for anything left after a crash. Adding Redis or Celery would add operating risk
without a problem to solve.

**Q: How do you keep the frontend and backend consistent?**
One registry in Python is the source of truth. A script exports `tools.json` and the OpenAPI schema; `openapi-typescript` turns the schema
into `schema.d.ts`. CI regenerates all three and fails if the committed files differ, so metadata and types cannot drift.

---

## 2. Backend libraries

**Q: Why FastAPI?**
It is the framework named in our project rules, and in practice the deciding factors were typed validation through Pydantic, a generated
OpenAPI schema we feed into the frontend types, and async handling around subprocess work. Flask would have us hand-write validation;
Django would bring an ORM and admin we do not use. Honest limit: FastAPI is still on a 0.x version, so I pin exact versions.

**Q: What happens inside when someone protects a PDF?**
The browser sends multipart form data with the file and password in the body, never the URL. Middleware runs first: a request ID, security
headers, then rate limiting, with a stricter bucket for password tools. The route takes a job slot from a semaphore so we cap concurrent jobs.
`python-multipart` parses the small form. The service validates size, extension, declared type and the file signature, creates a per-job
directory, writes the password to a restricted temp file, and calls `qpdf` with an argument list and no shell. It re-checks the output, returns
it, and wipes the directory and password file.

**Q: Why qpdf for encryption and pypdf for optimisation, two tools for PDFs?**
Documented: pypdf cannot write AES without the optional `cryptography` package, which we deliberately keep out of the runtime image, and
qpdf was already on our candidate list. My assessment is that pypdf is now the weaker link, because it serves exactly one feature and the image
already contains qpdf. I would consider moving the optimiser to qpdf later, but I would re-measure output sizes first, because the results
would differ. It is a cleanup, not a fire.

**Q: What are the security risks of handling untrusted PDFs, and what did you do?**
Parsers fail on hostile files, so parsing runs in a spawned process with a timeout and, on Linux, an address-space limit. Uploads are validated
before processing. Filenames and paths from the client are never trusted. qpdf runs without a shell, with a minimal environment, and its output is never logged. Passwords are never in URLs,
logs, error messages or argv. The container is read-only with all capabilities dropped. I would not claim Docker is a full sandbox, and our docs say so.

**Q: How do you stop password guessing on Unlock?**
There is a strict request limit for the two password endpoints, a lockout after five wrong passwords per client in fifteen minutes, and a
per-file lockout of ten failures an hour. I would tell an interviewer this slows guessing, it does not make it impossible. A review found the
per-file lockout can be evaded by changing the file's bytes, and that is a known open item.

**Q: What does the rate limiter not do?**
Its counters are in memory per process, so they reset on restart and would not work across several replicas. For one container on one host that is acceptable;
if we scaled out we would need shared state.

---

## 3. Browser-side PDF

**Q: Why two PDF libraries?**
They do different jobs. `pdfjs-dist` reads and renders; it cannot write. `@cantoo/pdf-lib` writes and edits; it cannot render. Merging
needs only pdf-lib. The editor needs both: pdf.js for the page view and text positions, pdf-lib to put the edits into the file.

**Q: Why the `@cantoo` fork of pdf-lib?**
Documented: upstream pdf-lib 1.17.1 has had no release since 2022, and the fork is maintained. The risk is a smaller maintainer base, which we manage by pinning and by having
our own geometry and export tests.

**Q: What are pdf-lib's limits that you had to work around?**
From our plan document: it appends drawing without isolating the page's existing graphics state, and its form flatten can silently
drop a widget, so we wrote our own flatten and tested both. It cannot open AES-256 encrypted files, so encrypted PDFs are rejected with a clear message, and we send people to Unlock. It also runs on the
main thread.

**Q: How do you know text lands in the right place on rotated pages?**
Page placement goes through a geometry module that handles `/Rotate`, page-box offsets and `UserUnit`. We checked it three ways: against pdf.js on
2,000 random pages, and against PDFium (via `pypdfium2`, a dev-only oracle) on 264 cases with the worst centroid error just under our half-pixel tolerance. I would say
"just under the tolerance", not "perfect". These numbers come from the engineer's reports in this project, and I did not re-run them myself.

**Q: How does the editor handle fonts?**
The built-in PDF fonts cover Western European text only, so we embed Noto Sans (Latin, Greek, Cyrillic, Vietnamese). pdf-lib needs `@cantoo/fontkit` for that.
Noto is OFL-1.1, the package is dev-only and the files are copied at build with a hash check; we serve `OFL.txt`. We do not support
CJK or complex scripts like Hindi or Arabic, and a missing character is refused by name instead of drawing a blank.

**Q: The "Match text style" feature: what is true and what is not?**
It reads text runs from pdf.js and lets you pick size, bold, italic and a font category from existing text. The page says "closest match",
because PDFs embed only subsets of fonts, so we cannot reuse the original font. Colour is an estimate sampled from rendered pixels, and
the measured worst error was 56 out of 255 on very thin strokes, and 0 on strokes 2 pixels or thicker. Text over images or transparency is untested.

---

## 4. Frontend platform

**Q: How do you keep the first load small?**
Every tool is a `React.lazy` import, so pdf-lib, pdf.js, fontkit, the spreadsheet libraries and `cronstrue` load only when someone opens a tool that
uses them. A bundle budget script in CI fails the build if the Home entry or typical tool routes grow past set limits. At the last run the Home entry was
about 107 KB gzipped.

**Q: A single-page app has weak SEO. What did you do?**
A Vite plugin writes one HTML file per real route with its own title, description, canonical, Open Graph tags and JSON-LD, plus a sitemap when the
site URL is set. Nginx serves those files and returns real 404s with a noindex page. We did not add server-side rendering because the deployment is static files plus one small API.

**Q: Why Vite and not Next.js?**
My assessment: Next.js would add a Node server runtime to a deployment that is otherwise static, and we need none of its server features. Vite gives a fast
build, worker support and a plugin hook. One trade-off is that our Docker image skips `tsc` because the type-check dominated build time on the small server; CI still type-checks.

**Q: What would you do about main-thread freezing?**
Move the heavy PDF, image, hash and ZIP work into Web Workers, as we already did for spreadsheets and regex. I would first measure how long each tool blocks, because the audit
recorded the risk but not the block times.

---

## 5. Data and developer tools

**Q: Why write your own diff and CSV parser?**
My assessment: they are small, well-defined, and central to tools. Our diff is a Myers O(ND) implementation of about 200 lines, and we compared its minimality against GNU `diff --minimal`.
Our CSV code gives exact control over quoting, header warnings and safe handling of header names such as `__proto__`, a bug our own tests caught. The trade-off is that we own the bugs.

**Q: Why those spreadsheet libraries and not SheetJS?**
Documented: `read-excel-file` and `write-excel-file` have small, clean licence trees. `write-excel-file` is deliberately pinned at 4.1.1 because newer versions pull a package whose tree has open advisories,
so `npm audit` would fail. There is also a known string defect in 4.1.1 that we work around. My own caution about SheetJS is its distribution and licensing situation, which I would review separately; I have not done that.

**Q: How do you handle user Markdown safely?**
`marked` parses it and DOMPurify sanitises it with an allowlist: no scripts, event handlers, SVG, MathML, forms, styles, remote images or unsafe URL schemes. DOMPurify is dual-licensed MPL-2.0 or Apache-2.0 and the owner
chose Apache-2.0.

**Q: Why WebCrypto for hashing, and why no MD5?**
It is native and fast and needs no dependency. It requires a secure context, so on plain HTTP it shows an explanation. MD5 is not offered because the browser API does not provide it and because we did not want to promote it for
anything security related.

---

## 6. Quality and delivery

**Q: How do you test that output is actually correct?**
The rule in our project file is that a 200 response is not proof. We check output with independent tools: pypdf and PDFium for PDFs, openpyxl for spreadsheets, Python's standard library and a brute-force reference
for time zones and cron. These oracles are used locally and are not shipped or in the requirements files. We then decode outputs in a real browser through Playwright on a desktop and a Pixel 7 profile.

**Q: What is not tested?**
Firefox and Safari, real touch devices, screen readers, Acrobat or Preview opening our PDF output, and behaviour under heavy load. CI has so far been checked by us only through the engineers' local runs plus what the server showed on deploy.
I cannot see the CI status from here, so I would not say it is green.

**Q: How do you deploy?**
One script, `deploy.sh <branch> <version>`, run on the server. It refuses a dirty tree, fast-forwards the branch, builds images tagged by version one at a time (the host has two cores and 3.7 GB of RAM), starts Compose, waits for the health check, and
keeps the last three image versions for rollback. A failed build leaves the old containers running.

**Q: What is the main licence risk?**
No GPL, LGPL or AGPL code is in the application. The things to review are the Debian qpdf package's copyright and linked libraries, which we have not read, the pdf.js bundled font and ICC data, and the dual licence on DOMPurify. We excluded PyMuPDF and
Ghostscript on purpose because of AGPL, and FFmpeg until its build can be reviewed.

---

## 7. Trade-off and replacement questions

**Q: If you could change one dependency, which?**
`pypdf`, and only as a cleanup: it serves one tool while qpdf is already in the image. The benefit is one fewer package. The cost is rewriting the optimiser and re-measuring output sizes. I would not change `@cantoo/pdf-lib` or `pdfjs-dist`: they are the core of
the PDF tools and replacing them touches dozens of files.

**Q: Which dependency worries you most?**
`jsqr`, since upstream has not released since 2019, though it has no known advisory and sits in one file. Then the pdf-lib fork's small maintainer base, and the unlocked transitive Python dependencies.

**Q: What would you add first if traffic grew?**
Error tracking and an uptime check, since there is no monitoring in the code. Then Web Workers for heavy tools and shared rate-limit state if we ran more than one backend replica. Real PDF compression and OCR are features, not scale fixes, and OCR would need a licence audit and a measured accuracy test first.

**Q: What would you do differently?**
I would lock Python transitive dependencies and pin the qpdf package earlier so builds are reproducible, and verify the image on a real Docker host before the first release, instead of finding behaviour on the server.

---

## 8. Facts to be careful about

- Do not say OpenTools is "open source" in public wording yet; the repository is private and the site copy was changed for that reason.
- Do not say accuracy figures beyond what is measured (see `docs/TEST_REPORT_*.md`).
- Do not say "files never leave your device" for the three backend tools; they are uploaded, and the default retention setting is 30 minutes (`retention_minutes` in `backend/app/core/config.py`).
- Do not call Docker a sandbox.
