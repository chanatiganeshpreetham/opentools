# OpenTools --- Claude Code Project Instructions

> These instructions are authoritative for all development in this
> repository. Read this file before planning or changing code. If a user
> request conflicts with a security, licensing, privacy, or correctness
> requirement below, explain the conflict and propose a compliant
> alternative.

## 1. Project identity

**Name:** OpenTools\
**Purpose:** A free, privacy-first, open-source collection of practical
online utilities for documents, PDFs, images, developers, data, and
everyday business workflows.

**License:** MIT for original project code. Third-party dependencies
retain their own licenses and notices.

**Deployment targets:** 1. Public website operated by the project
maintainers. 2. Self-hosted deployment using Docker Compose.

**Core product promise:** - Core features work without paid APIs, paid
SDKs, proprietary cloud services, or mandatory accounts. - Prefer
processing files locally in the browser when practical. - Use the Python
backend for operations that genuinely require server-side processing. -
No document contents are sent to external services. - Basic utilities do
not require sign-in. - No watermarks or artificial feature
restrictions. - Explain processing mode and file-retention behavior
clearly.

Do not claim that hosting is free. Public hosting, bandwidth, storage,
and compute can incur costs.

## 2. How to work

Work incrementally. Do not attempt to build the entire product in one
pass.

Before implementation: 1. Inspect the existing repository, current
branch, files, dependencies, and git status. 2. Read this file and all
relevant project documentation. 3. Identify existing functionality; do
not overwrite or replace working code without a reason. 4. Compare the
requested work against the roadmap and current progress tracker. 5.
State the proposed scope, files likely to change, dependencies required,
risks, and acceptance criteria. 6. Ask a question only when a genuinely
blocking product or security decision cannot be resolved safely.
Otherwise use conservative defaults and document them.

During implementation: - Complete one coherent task or phase at a
time. - Keep changes focused and maintainable. - Do not create
placeholder buttons or pretend functionality is complete. - Do not
silently skip failed tests. - Do not suppress errors merely to make
tests pass. - Do not add dependencies for functionality already
available in the standard library or approved stack. - Do not perform
broad refactors unrelated to the task. - Never discard user changes or
reset files without explicit permission. - Do not commit, push, publish,
or deploy unless explicitly asked. - Do not expose secrets, tokens,
uploaded file contents, or private environment values in logs.

After implementation: 1. Run formatting, linting, type checks, unit
tests, integration tests, and relevant end-to-end tests available in the
repository. 2. Exercise the feature with valid, invalid, boundary, and
malformed inputs. 3. Inspect generated output, not only HTTP status
codes. 4. Fix failures caused by the change. 5. Report exact commands
run and their results. 6. Update `docs/PROJECT_STATUS.md`, relevant
documentation, and test coverage notes. 7. Identify remaining risks and
unfinished work honestly.

A phase is complete only when its acceptance criteria pass or any
remaining limitation is explicitly documented and approved. Do not mark
a phase complete because code was merely written.

## 3. Architecture principles

Use a **modular monolith**, not microservices, for the initial product.

### Frontend

-   React
-   TypeScript with strict type checking
-   Vite
-   Tailwind CSS
-   Accessible reusable components
-   Browser Web Workers for expensive local processing where appropriate
-   Vitest for unit tests
-   Playwright for end-to-end tests

### Backend

-   Python
-   FastAPI
-   Pydantic
-   Pytest
-   Explicit service boundaries for each tool category
-   A common tool contract and registry
-   Temporary, isolated processing directories

### Deployment

-   Docker and Docker Compose
-   Nginx reverse proxy
-   Non-root runtime users
-   Health checks
-   Configurable limits and environment variables
-   No Kubernetes for the initial release

### Persistence

-   No database is required for the initial release.
-   Do not add PostgreSQL or Redis unless a demonstrated requirement
    justifies them.
-   Use short-lived temporary storage for server-side jobs.
-   If distributed jobs are introduced later, document why an in-process
    or simpler worker approach is insufficient.

## 4. Browser-first hybrid processing

Choose the processing location deliberately for each tool.

### Prefer browser-side processing for

-   JSON formatting and validation
-   Text utilities and diff
-   Base64 and URL encoding
-   UUID and QR generation
-   Basic CSV operations
-   Image resize, crop, conversion, and compression where browser
    libraries are suitable
-   PDF operations where a vetted browser library provides the required
    correctness

### Use Python backend processing when justified

-   OCR
-   Complex spreadsheet operations
-   Large or batch document workflows
-   Server-side conversion requiring native processing tools
-   CPU-intensive operations that cannot reasonably run in the browser

The tool registry and UI must state the processing mode. Never upload a
file to the backend when the selected feature can safely complete
locally and the user has not requested server processing.

Do not claim that browser processing is universally safer or more
accurate. Explain real limitations, browser compatibility, and resource
constraints.

## 5. Tool contract and registry

All utilities must be discoverable through a consistent registry. Avoid
separately hardcoding tool metadata in multiple frontend and backend
locations.

Each tool definition should include, as appropriate: - Stable tool ID -
Display name - Category - Description - Input and output formats -
Processing mode (`browser`, `backend`, or `hybrid`) - File-size and
resource limits - Whether multiple files are supported - Privacy and
retention explanation - Availability status - Documentation reference

Backend tools should use a documented interface with validation,
processing, and cleanup responsibilities. Keep business logic out of
route handlers.

Use typed schemas and explicit error types. Do not dynamically import
arbitrary user-supplied module names or execute user-supplied code.

## 6. Dependency and licensing policy

The project's own code is MIT licensed. Every dependency, native binary,
browser package, font, model, model weight, and bundled data asset must
be reviewed separately.

### Candidate dependencies --- verify exact pinned versions before adoption

  -----------------------------------------------------------------------
  Purpose                 Candidate               License / review
  ----------------------- ----------------------- -----------------------
  PDF manipulation        pypdf                   BSD-3-Clause; verify
                                                  release metadata

  Browser PDF rendering   PDF.js                  Apache-2.0; verify
                                                  package and notices

  PDFium bindings         pypdfium2               Review package and
                                                  bundled PDFium notices

  PDF optimization        qpdf                    Apache-2.0; verify
                                                  version

  Images                  Pillow                  MIT-CMU; verify notices

  Computer vision         OpenCV                  Apache-2.0 for current
                                                  releases; verify
                                                  package

  Excel                   openpyxl                MIT

  Data processing         pandas                  BSD-3-Clause

  API                     FastAPI                 MIT

  QR generation           qrcode                  BSD-3-Clause

  OCR                     PaddleOCR               Apache-2.0 code;
                                                  separately audit model
                                                  weights and
                                                  dependencies
  -----------------------------------------------------------------------

These are candidates, not blanket approvals. Check current license
files, transitive dependencies, native binaries, model licenses, and
distribution requirements before adding them.

### Do not add by default

-   PyMuPDF: AGPL/commercial licensing model requires a deliberate legal
    decision.
-   Ghostscript: AGPL/commercial licensing model requires a deliberate
    legal decision.
-   FFmpeg: defer until the exact build configuration, linked
    components, distribution model, and LGPL/GPL obligations are
    reviewed.
-   Any paid API, proprietary SDK, hosted AI endpoint, or service
    requiring a commercial key.

If a proposed dependency has unclear, incompatible, or dual
licensing: 1. Do not install it automatically. 2. Explain the licensing
issue. 3. Find a compatible alternative. 4. If no adequate alternative
exists, describe the trade-off and ask for a decision.

Maintain: - `THIRD_PARTY_NOTICES.md` - `DEPENDENCY_LICENSES/` where
appropriate - An automatically generated SBOM, preferably SPDX -
Dependency and vulnerability scan reports

Use pinned, reproducible dependency versions and lockfiles. Re-run the
license audit when dependencies change.

## 7. Security requirements

Treat every uploaded file as untrusted input.

Required controls for server-side processing: - Validate file size
before processing. - Validate extension, declared MIME type, and file
signature/magic bytes where applicable. - Do not trust filenames or
paths from clients. - Generate random server-side filenames and job
identifiers. - Prevent path traversal and unsafe archive extraction. -
Apply archive expansion, file-count, nesting, and decompressed-size
limits. - Use per-job isolated directories. - Run workers as non-root
with least privilege. - Apply CPU, memory, process, disk, and
execution-time limits. - Restrict worker network access by default. -
Use read-only container filesystems where practical. - Do not mount
Docker sockets into processing containers. - Do not render uploaded HTML
or documents in a privileged origin. - Avoid arbitrary URL fetching;
protect against SSRF. - Rate-limit public backend endpoints. - Return
safe error messages without stack traces or internal paths. - Never log
document contents or secrets. - Use cryptographically secure random
download tokens. - Ensure users cannot access another job's output by
guessing identifiers.

Temporary-file policy: - Default retention: delete completed and failed
job files within 30 minutes. - Provide a cleanup mechanism that also
handles abandoned jobs after crashes. - Make retention configurable for
self-hosted operators. - Do not persist uploaded files or outputs by
default. - Explain that browser-side operations do not upload files.

Docker is not, by itself, a complete security sandbox. Document the
isolation assumptions and hardening measures.

## 8. Reliability and correctness

A successful HTTP response is not proof that a file operation is
correct.

For every tool, test: - Normal valid inputs - Empty inputs - Corrupt or
malformed files - Unsupported formats - Boundary sizes and page counts -
Unicode and unusual filenames - Large inputs within configured limits -
Multiple-file workflows - Failure cleanup - Output integrity and
readability

Examples: - PDF merge: verify page count, page order, dimensions, and
output readability. - PDF split: verify each output contains exactly the
requested pages. - PDF rotate: verify page rotation metadata and
rendered orientation. - Image conversion: verify dimensions, format, and
decodability. - Excel transformations: verify sheets, values, formulas,
dates, and relevant formatting expectations. - OCR: evaluate against a
labeled sample corpus; report measured accuracy and known limitations.
Never promise perfect recognition.

Do not invent compression ratios or accuracy percentages. Measure them
on representative test corpora.

## 9. UX and accessibility

The product is for ordinary users as well as developers.

Requirements: - Responsive desktop and mobile layouts. - Clear category
navigation and search. - Plain-language descriptions. - Drag-and-drop
plus a keyboard-accessible file picker. - File preview where useful. -
Clear processing progress and cancellation where supported. - Useful
errors and recovery instructions. - Download result and
process-another-file flows. - Visible local-versus-server processing
indicator. - Explain file retention before server upload. - Accessible
labels, focus states, keyboard operation, and sufficient contrast. - No
deceptive buttons, fake progress, forced registration, or unnecessary
popups.

Do not make the interface look like a generic AI dashboard. Use a clean,
restrained utility-product design.

## 10. Initial MVP scope

Build and verify these tools before expanding:

### PDF

1.  Merge PDF
2.  Split PDF
3.  Rotate PDF
4.  Reorder pages
5.  Delete pages
6.  PDF to images
7.  Images to PDF
8.  Basic lossless/structural PDF optimization, with honest explanation
    of limitations

### Images

9.  Image compression
10. Image resize
11. Image crop
12. Image format conversion
13. EXIF metadata removal

### Developer

14. JSON formatter and validator
15. JSON to CSV
16. CSV to JSON
17. Base64 encode/decode
18. URL encode/decode
19. UUID generator
20. Hash generator
21. Text diff checker

### Later phases

-   Excel duplicate cleaner and spreadsheet tools
-   OCR and text extraction
-   Business document generators
-   Audio and video tools
-   Optional local-model features

The MVP list is a target, not permission to implement all tools in one
giant change. Follow the roadmap and release gates.

## 11. Testing and quality gates

Use: - Pytest for backend tests - Vitest for frontend unit tests -
Playwright for end-to-end browser tests - Ruff for Python linting and
formatting - mypy or an agreed static type checker where practical -
TypeScript strict mode - Dependency vulnerability scanning - License
inventory and SBOM generation

For the initial tools, aim for 30--50 meaningful test cases per tool
where complexity warrants it. Do not pad test counts with duplicate
trivial tests. Maintain a representative fixture corpus and never commit
sensitive user documents.

CI should run relevant lint, type, test, build, license, and security
checks. A failing required check must not be described as passing.

## 12. Documentation and project tracking

Maintain these documents: - `README.md`: project overview, features,
screenshots, quick start - `docs/PROJECT_STATUS.md`: current phase,
completed work, tests, known issues, next tasks - `docs/ROADMAP.md`:
phases and acceptance criteria - `docs/ARCHITECTURE.md`: system
boundaries and data flows - `docs/SECURITY.md` or root `SECURITY.md`:
threat model and reporting process - `docs/DEPENDENCIES.md`:
dependency/license decisions - `CONTRIBUTING.md`: local setup, coding,
tests, pull requests - `THIRD_PARTY_NOTICES.md`: notices and
attributions - `.env.example`: documented non-secret configuration

Update the progress tracker at the end of each coherent task. Record: -
What changed - What works - Commands/tests run and their actual
outcomes - Known issues - License/security decisions - Next recommended
task

## 13. Definition of done

A tool is complete only when: - Its UI is usable on desktop and
mobile. - Inputs are validated. - Processing mode is correctly
communicated. - Output is validated and downloadable. - Errors are
understandable. - Temporary files are cleaned up if backend processing
is used. - Tests cover normal, invalid, and boundary cases. -
Documentation is written. - Dependencies have passed license review. -
No known critical security issue remains.

A phase is complete only when all its acceptance criteria are met, or
explicitly listed exceptions are approved.

## 14. Communication format

At the beginning of each phase, report: 1. Objective 2. Scope 3.
Existing code to reuse 4. Planned files and components 5. Dependencies
and license implications 6. Security and privacy implications 7.
Acceptance criteria

At the end, report: 1. Completed work 2. Files changed 3. Commands
executed 4. Tests passed and failed 5. Build/deployment status 6.
Remaining limitations 7. Next phase recommendation

Be direct and evidence-based. Never claim a feature, test, audit,
deployment, or security property is complete unless it has actually been
verified.
