# Text tools

Five browser-only tools (registry category `developer`, shown under the **Text** group on Home; the grouping is a
frontend display concern in `frontend/src/lib/site/catalog.ts`, there is no backend `text` category). Plus the
existing Text diff checker (documented in `TOOLS_DEVELOPER.md`). Nothing is uploaded; there is no backend route.

| Tool | ID | Logic | UI |
|------|----|-------|----|
| Case converter | `text-case-converter` | `src/lib/text/caseConvert.ts` | `src/tools/text/CaseConverter.tsx` |
| Word and character counter | `word-counter` | `src/lib/text/stats.ts` | `WordCounter.tsx` |
| Line tools (sort, dedupe, number...) | `line-tools` | `src/lib/text/lines.ts` | `LineTools.tsx` |
| Find and replace | `find-replace` | `src/lib/text/regexCore.ts` | `FindReplace.tsx` |
| Regex tester | `regex-tester` | `regexCore.ts` + `regexRunner.ts` + `regex.worker.ts` | `RegexTester.tsx` |

## Decisions and definitions
- **Case converter.** UPPER/lower use `toLocaleUpperCase/LowerCase` (full Unicode mappings: `straße` -> `STRASSE`, Greek
  final sigma, Turkish dotted I with the optional language field, emoji and combining marks untouched). Title case
  capitalises the first letter after any non-letter (apostrophes do not start a new word). camelCase, PascalCase,
  snake_case, kebab-case and CONSTANT_CASE split text into words at separators, lower-to-upper boundaries and
  acronym ends (`HTTPServerError` -> `http_server_error`); symbols and emoji act as separators there, and
  acronyms are flattened (`HTTPServer` -> `httpServer`).
- **Word counter.** Characters are grapheme clusters (`Intl.Segmenter`), so an emoji ZWJ family is one character.
  A word is a whitespace-separated token containing a letter or digit (this equals `wc -w` for ordinary text;
  stand-alone punctuation such as `-` is not counted, unlike `wc`). Tokens with Han, kana, Thai, Khmer, Lao or
  Myanmar text use the browser's word segmenter; that count is approximate. Sentences use `Intl.Segmenter` with a
  single line break treated as a space. Reading time = words / 200 per minute (a convention, not a measurement).
- **Line tools.** Alphabetical sort uses `Intl.Collator` for the chosen/browser language, or raw UTF-16 order
  (like `LC_ALL=C sort`). Number sort reads the leading decimal number (like `sort -n`); lines with no number
  go last in original order. All sorts are stable. Shuffle uses `crypto.getRandomValues` with rejection sampling
  (no modulo bias). De-duplication compares after NFC normalisation, optional trim/case-insensitive, keeps first
  or last, preserves order and reports how many lines were removed.
- **Find and replace / Regex tester.** Dialect: JavaScript (ECMAScript) regular expressions (differs from PCRE and
  Python). Plain-text mode escapes the pattern and treats `$` in the replacement literally. "Whole words" uses
  Unicode lookarounds (`\p{L}\p{N}_`), not ASCII `\b`. Replacement supports `$1`, `$&`, `$<name>` in regex mode.
  The regex always runs in a fresh **Web Worker that is terminated after 2 seconds**, so catastrophic patterns
  report "Stopped after 2 seconds" instead of freezing the tab. Match storage is capped (1000 in the tester; the
  total is still counted); highlighting is capped at 1000 matches. The text is rendered through React text
  nodes (never `innerHTML`).

## Known limitations
- Word/sentence counts for CJK/Thai text are approximate; sentence counting follows ICU rules, which can differ
  from other tools on abbreviations ("e.g.", "Dr.").
- `Intl.Segmenter` needs a current browser (Chrome 87+, Safari 14.1+, Firefox 125+).
- Regex features depend on the browser's JavaScript engine (for example lookbehind and `v` flag support).
- The time-out is wall-clock; a slow device may stop a pattern that a fast one finishes.
- Case-converter locale rules are only as good as the browser's ICU data.
- Only Chromium was tested. No manual screen-reader audit.

## Tests
- Vitest `src/lib/text/text.test.ts` (47 cases): fixture tables for every case style; Unicode (ß, final sigma,
  Turkish I, combining marks, emoji, Cyrillic); `wc -w` oracle value (20) and grapheme/ZWJ/flag counts; `sort -n` and
  `LC_ALL=C sort` oracle orderings (values produced with GNU coreutils in Git Bash, 2026-12-11); a seeded
  200-iteration property test (permutation, idempotence, stability); chi-square uniformity of `randomBelow`
  (60 000 draws, 6 buckets, critical value 20.5 at p=0.001) and a forced-biased-source test proving rejection
  sampling; regex matches compared with `String.matchAll`; literal/`$` handling; whole-word Unicode boundaries;
  invalid patterns/flags; match cap; `__proto__` group names.
- Playwright (`e2e/text-tools.spec.ts`, desktop and Pixel 7): each tool end to end including a downloaded file, and a
  ReDoS test: `(a+)+$` on 60 `a` + `!` shows "Stopped after 2 seconds" within 8 s and the page keeps working
  (a normal pattern runs afterwards); plus "no non-GET requests".
