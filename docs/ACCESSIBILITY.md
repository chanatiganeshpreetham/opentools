# Accessibility audit plan (Phase 6, item P6-7)

Target: WCAG 2.2 level AA for every page and tool. **Status: planned, not executed.** What exists today is limited to
automated checks listed under "Already automated"; no screen-reader or manual audit has been done, and no claim of
conformance is made anywhere.

The owner decided not to add `@axe-core/playwright`. If that changes, an axe run would be an addition to this plan, not a
replacement for it: automated tools find roughly a third of real problems at best.

## Already automated (what the repository checks today)
- Colour contrast of the design tokens in light and dark themes (`src/lib/site/contrast.test.ts`).
- One `h1` per page and no horizontal overflow at 360 px for the newest tools (`e2e/dev-phase6.spec.ts`, `e2e/dev2-phase6.spec.ts`).
- Playwright tests find controls by their accessible names (labels, roles), so unlabeled controls tend to fail those tests.
- Keyboard-reachable file pickers (the real file input stays focusable).

## Scope
1. Home, category pages, search, tool page shell, About, Privacy, Keyboard shortcuts, 404.
2. One representative tool per interaction pattern: file drop and process (Merge PDF), multi-file with ordering (Reorder),
   options form (Image resize), text in and out (JSON formatter), table output (Loan calculator, CSV statistics),
   canvas and preview (Crop image), live preview of untrusted HTML (Markdown preview), results with copy buttons (Palette).
3. Every remaining tool gets the quick pass in section "Quick pass".

## Environments
| Combination | Purpose |
| --- | --- |
| NVDA + Firefox (Windows) | primary screen-reader pass |
| NVDA or JAWS + Chrome (Windows) | second pass |
| VoiceOver + Safari (macOS) | primary on Apple desktop |
| VoiceOver + Safari (iOS) | touch and rotor navigation |
| TalkBack + Chrome (Android) | touch navigation |
| Keyboard only, no screen reader | every page |
| 200 % and 400 % zoom, 320 px wide | reflow (WCAG 1.4.10) |
| Windows High Contrast / forced colours | custom controls remain visible |
| `prefers-reduced-motion`, dark and light themes | motion and contrast |

## Manual checks per page
- Keyboard: every control reachable in a logical order; visible focus; no keyboard trap; shortcuts can be turned off or need a modifier (2.1.4); skip link works.
- Names and roles: every input has a label; buttons say what they do; icon buttons have a name; groups use fieldset and legend; tables have captions and header cells.
- Status: progress, errors and results are announced once (`role="status"` or `role="alert"`), focus moves to the result heading after processing, and errors say how to recover.
- Drag and drop always has the file-picker alternative; no action needs dragging only (2.5.7).
- Targets at least 24 by 24 CSS px (2.5.8).
- Zoom and reflow: no loss of content or horizontal scrolling at 320 px.
- Colour: nothing relies on colour alone (verdicts, file status, palette results state the text too).
- Language and titles: the document language is set; each tool page has a unique title; headings are in order and there is one `h1`.
- Untrusted output (Markdown preview) cannot inject headings, landmarks or focus traps.
- Time: nothing times out; no auto-updating content other than progress.

## Quick pass for every tool (about 5 minutes each)
Tab through the page with the keyboard only; load a sample; run it; confirm the result is reachable and announced; trigger one
error and confirm the message is readable; check at 360 px.

## Recording and triage
- One table in the audit report: page, check, environment, result, evidence (screenshot or recording), WCAG criterion, severity.
- Severity: blocker (cannot complete the task), major (completes only with difficulty), minor, advisory.
- Release rule: no open blocker; each major issue is fixed or accepted by the maintainer in `docs/RELEASE_CHECKLIST.md`.
- Fixes to shared components go through the UX owner; tool-level fixes follow the normal test-first path with a regression test.

## Who and when
Maintainer assigns an auditor, ideally someone who uses a screen reader daily, and approves any budget for external testers. The
plan is executed before the first public release (see `docs/RELEASE_CHECKLIST.md`, section 7) and again after large UI changes.
