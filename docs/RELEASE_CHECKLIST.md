# Release checklist (Phase 6, item P6-11)

This list gates any public release. Nothing here has been run for a release yet. **Owner authorisation boxes are deliberately
unchecked: only the maintainer ticks them.** An engineer or agent must not deploy, tag, publish or announce.

How to use: copy this file into the release issue, tick each box with the date, commit hash and who verified it, and attach
evidence (command output, run links). A box with no evidence stays unticked.

## 1. Authorisation (maintainer only)
- [ ] Maintainer authorises a release of commit `________` (date `________`)
- [ ] Maintainer authorises deployment to the public host `________`
- [ ] Maintainer accepts the open limitations listed in section 9

## 2. Source state
- [ ] Working tree clean; release commit is on `main` and tagged `vX.Y.Z`
- [ ] `docs/PROJECT_STATUS.md` states the exact counts, and they match a fresh run
- [ ] No secrets in the repository or history (`.env` files, tokens); `.env.example` lists exactly the variables the code reads (`backend/tests/test_deploy_config.py` checks this)

## 3. Automated gates (all must pass on the release commit, in CI)
- [ ] Backend: `pytest`, `ruff check`, `ruff format --check`, `mypy`
- [ ] Frontend: `tsc -b --noEmit`, `eslint`, `prettier --check`, `vitest run`, `npm run build`
- [ ] `node scripts/export-tools` equivalent: `python backend/scripts/export_tools.py --check` shows the registry and `tools.json` in sync
- [ ] `backend/openapi.json` re-exported and unchanged (or the change reviewed)
- [ ] Playwright: the full suite on the desktop and mobile projects (not only the targeted specs)

## 4. Licences and supply chain
- [ ] `node scripts/check-licenses.mjs` passes (every runtime package MIT, Apache-2.0, BSD, ISC or 0BSD)
- [ ] `node scripts/generate-licence-texts.mjs --check` is up to date; `THIRD_PARTY_NOTICES.md`, `docs/DEPENDENCIES.md` and `RUNTIME_LICENCES` in `frontend/src/lib/site/licences.ts` agree
- [ ] `npm audit --omit=dev` reports 0 vulnerabilities (or each finding is reviewed and recorded)
- [ ] Python dependency audit (pip-audit or equivalent) reviewed
- [ ] SBOM generated for the release artefacts and attached
- [ ] No PyMuPDF, Ghostscript, FFmpeg or paid services present

## 5. Containers and deployment (needs a real host)
- [ ] `docker compose build` succeeds from a clean checkout
- [ ] Containers run as non-root, read-only root filesystem where configured, health checks go healthy
- [ ] `nginx -t` passes in the built image
- [ ] Response headers checked with `curl -I` on the running stack: CSP, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, cache headers
- [ ] CSP checked in real Chrome, Firefox and Safari: no violations in the console on Home, one tool of each category (PDF worker, image canvas, Markdown preview, QR)
- [ ] Rate limiting observed: 429 with `Retry-After`; per-client job limit gives 429 `client_busy`
- [ ] Request body limit and timeouts behave as in `docs/OPERATIONS.md` (413, 504 envelopes)
- [ ] Temporary job directories are removed within the retention time, also after a killed worker (see the cleanup test in OPERATIONS.md)
- [ ] TLS and HSTS configured on the public host; HTTP redirects to HTTPS

## 6. Functional verification on the deployed stack
- [ ] Each of the MVP tools (CLAUDE.md section 10) run once end to end with a real file; output opened in a second program
- [ ] Server-side PDF optimise: valid, invalid, oversize and encrypted inputs behave as documented
- [ ] Privacy page text matches `frontend/src/generated/tools.json` (processing modes, retention)
- [ ] 404 page, offline behaviour and the keyboard shortcuts page checked

## 7. Accessibility and browsers
- [ ] `docs/ACCESSIBILITY.md` audit plan executed; findings recorded; no open blocker
- [ ] Browser matrix: current Chrome, Firefox, Safari (macOS and iOS), Edge, Chrome on Android
- [ ] 360 px width: no horizontal scrolling on any tool page (automated check exists for the newest tools only)

## 8. Performance and abuse
- [ ] Large-file benchmark for browser tools (memory and time at the documented limits) recorded
- [ ] Load test of the backend with the configured limits recorded
- [ ] External security review or penetration test, or an explicit maintainer decision to skip it

## 9. Known limitations to confirm before release
Copy the current list from `docs/PROJECT_STATUS.md` ("Known issues" and "NOT done") and tick each one that is accepted.
- [ ] Accepted: ______________________________

## 10. After release (maintainer)
- [ ] Monitor logs and rate-limit counters for 24 hours (no document contents are logged)
- [ ] Publish the release notes and the `SECURITY.md` reporting address
- [ ] Record the release in `docs/PROJECT_STATUS.md`
