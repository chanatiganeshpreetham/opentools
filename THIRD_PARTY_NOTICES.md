# Third-Party Notices

OpenTools' original code is MIT licensed. Third-party dependencies keep their own licenses.

**Status (Phase 1):** runtime dependencies are listed in `docs/DEPENDENCIES.md` (backend: FastAPI, Starlette,
Pydantic, Uvicorn, pypdf and transitives; frontend: React, React Router, @cantoo/pdf-lib, pdfjs-dist, fflate and transitives), all MIT/BSD/Apache/PSF per
package metadata. **Full copyright notices and license texts have not yet been compiled** into this file or
`DEPENDENCY_LICENSES/`; that is required before any public release or container distribution (Phase 6).
CycloneDX SBOMs are generated in CI.

This file will list, for every shipped dependency: name, pinned version, license, copyright notice, and any
required attribution text (including bundled native binaries, fonts and data). It is regenerated and
cross-checked with the SBOM whenever dependencies change. Full license texts will live in `DEPENDENCY_LICENSES/`
where a license requires their inclusion. See `docs/DEPENDENCIES.md` for the review process.
