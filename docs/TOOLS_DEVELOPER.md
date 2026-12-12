# Developer tools (Phase 4)

All eight tools run **entirely in the browser**. No text or file is uploaded and no backend route was added.
No new dependency was added (CSV parsing and the diff algorithm are written in-repo; hashing uses the browser's
Web Crypto). Code: `frontend/src/lib/dev/`, UI: `frontend/src/tools/dev/`.

| Tool id | What it does |
| --- | --- |
| `json-formatter` | Validate, pretty-print (2/4 spaces, tabs), minify, optionally sort keys; errors show line and column when the browser reports one. |
| `json-to-csv` | Array of objects (or one object) to CSV. Delimiter choice, optional Excel BOM, optional formula protection. |
| `csv-to-json` | CSV/TSV to JSON. Delimiter auto-detect, header or no header, optional type detection. |
| `base64` | Text to Base64 and back (UTF-8), standard or URL-safe alphabet, optional padding; binary results can be downloaded. |
| `url-encode` | Percent-encode/decode as component, whole URL, or form data (space as `+`). |
| `uuid-generator` | v4 (random) and v7 (time-ordered) UUIDs, 1–1000 at a time, uppercase/no-hyphen options. |
| `hash-generator` | SHA-256 (plus SHA-1, SHA-384, SHA-512) of text or a file. |
| `text-diff` | Line diff (Myers algorithm) with line numbers, +/− markers, collapsed unchanged runs, unified-diff export. |

## Conversion limits (stated in the UI, nothing is silently lost)
- **JSON numbers** are parsed by JavaScript: integers beyond 9007199254740991 and decimals with more than 17
  significant digits are rounded. The tool detects these and warns. `1.0` is written back as `1`.
- **Duplicate JSON keys** keep the last value (JavaScript behaviour). Comments and trailing commas are invalid JSON
  and are rejected. Integer-like keys ("10") are always ordered first by JavaScript, even when sorting.
- **JSON to CSV:** nested objects flatten to `a.b` columns; arrays are written as JSON text in one cell; `null`
  becomes an empty cell (CSV cannot distinguish it from `""`); all values become text. Each of these is reported as
  a warning with a count. Two keys that flatten to the same column name are reported as overwritten values.
  Columns follow first-seen order, so output is deterministic.
- **CSV to JSON:** values stay text by default. With type detection, numbers with leading zeros (`007`) and integers
  beyond the safe range stay text. Empty/duplicate headers are renamed (`column_3`, `name_2`) and ragged rows keep
  every cell (missing cells `""`, extra cells `column_N`); both are reported.
- **CSV parsing** follows RFC 4180 (quotes, doubled quotes, delimiters and newlines inside quotes, CRLF/LF/CR) and
  strips a BOM. A stray quote inside an unquoted field is kept literally; an unterminated quote is an error naming
  the row. Completely empty lines are skipped.
- **CSV formula injection:** cells starting with `= + - @` can run as formulas in spreadsheets. An opt-in checkbox
  prefixes them with `'`; it is off by default because it changes the data.
- **Safe keys:** a key or header named `__proto__` is kept as ordinary data (own property), including when sorting.
- **Base64** is not encryption. Decoding accepts both alphabets, whitespace, a `data:` prefix and missing padding
  (with a warning); mixed alphabets and bad padding are errors. Non-UTF-8 results are treated as binary.
- **Hashing** needs a secure context (https or localhost); over plain http the browser disables Web Crypto and the tool
  says so. MD5 is not offered (not in Web Crypto; not adopting a dependency for a broken algorithm). SHA-1 is
  labelled legacy. Files are read into memory (100 MB limit). Plain hashes are not suitable for password storage.
- **Diff:** line based, line endings (LF/CRLF/CR) treated alike, optional ignore whitespace/case. Inputs that differ
  by more than 2000 lines are refused with a message (the shortest-edit-script memory grows with the number of
  differences), as is text over 5 million characters.
- A textarea normalises line breaks to LF, so copying CSV from the output box gives LF; the **downloaded** file keeps
  CRLF.

## Increment 5 additions: JWT decoder, Unix timestamp converter, colour converter
Three more browser-only tools (no backend route, no new runtime dependency).

### JWT decoder (`jwt-decoder`, `src/lib/dev/jwt.ts`)
- Decodes header and payload (Base64URL + JSON); shows `iat`/`nbf`/`exp` as UTC time with status relative to now.
- **Decoding is not verification.** The page says so. A signature is only reported valid after the user supplies a key:
  HS256/384/512 (shared secret, optionally Base64URL), RS/PS256/384/512 and ES256/384/512 (PEM `PUBLIC KEY` or public
  JWK) via Web Crypto. ES signatures use the JOSE raw r||s form. Private keys are refused. A key type that does not
  fit the header algorithm is an error (no algorithm confusion: an HS256 token is never checked against an RSA key).
- `alg: none` (any case) is shown as "Unsigned token" and can never be "valid". Missing/unknown algorithms are errors.
- Not supported: JWE (5 parts, reported as such), EdDSA, `x5c` certificate chains, claim validation (`aud`, `iss`).
- Tests (`jwt.test.ts`, 34): the public jwt.io sample and **RFC 7515 Appendix A.1** (HS256) vectors; HMAC, RSA, RSA-PSS
  and ECDSA signatures produced by **Node's OpenSSL** (an independent signer) verified by the Web Crypto code, wrong
  key/tampered payload/flipped signature bit/truncated or empty signature all invalid; malformed tokens; `__proto__`.

### Unix timestamp converter (`timestamp-converter`, `src/lib/dev/timestamp.ts`)
- Number -> instant: unit auto-detected from the digit count (<=11 digits s, 12-14 ms, 15-17 us, more ns) with a manual
  override; conversion uses BigInt so nanosecond values above 2^53 are exact; negative fractions floor toward the past.
  Date text -> instant in a chosen IANA zone (default: the device zone) unless the text has `Z` or an offset.
- DST: an **ambiguous** local time (clocks go back) resolves to the earlier instant (Python `fold=0`); a **non-existent**
  one is moved forward by the gap. The tool tells the user when either happens.
- Range: years -271821 to 275760 (JavaScript `Date`). Year 2038 and negative epochs work (tested).
- Tests (`timestamp.test.ts`, 183): 147 instant/zone/offset rows and 12 local-time rows whose expected values were
  generated by **Python 3.12 `zoneinfo`** (`timestamp.fixtures.json`; zones UTC, New York, London, Kolkata, Lord Howe,
  Chatham, Tokyo; DST transitions in 2024), a 2000-instant sweep against `Date.toISOString`, extended years,
  leap-day validation including 1900 vs 2000, unit conversions, hostile inputs. Note the expected values come from the
  tz data in Python versus the browser/Node ICU data; a difference in a historical rule would show as a test failure.

### Colour converter and contrast checker (`color-converter`, `src/lib/dev/color.ts`)
- HEX (3/4/6/8 digits), `rgb()`, `hsl()`, `hwb()`, `oklch()` in, all five out, with alpha. Colour names (`red`) and other
  spaces (`lab()`, `color()`) are not supported and say so. Out-of-sRGB-gamut input is flagged and clipped for
  HEX/RGB/HSL/HWB; OKLCH keeps the value.
- Contrast uses the WCAG 2.x formula and thresholds (AA 4.5/3, AAA 7/4.5). The displayed ratio is rounded to two decimals
  but never rounded up across a pass threshold. Transparency is ignored (stated in the UI).
- No colour library is shipped: the conversions are ~150 lines (Ottosson Oklab matrices as in CSS Color 4). `culori`
  4.0.2 (MIT) is a **dev-only oracle** in the tests (pinned as a devDependency; it was already in the tree via pdf-lib).
- Tests (`color.test.ts`, 54): CSS reference values (sRGB red = oklch(62.8% 0.2577 29.23)), culori agreement for OKLCH, HSL,
  HWB and contrast over 12 colours, 1000 seeded random HEX -> OKLCH -> HEX round trips, every output string re-parses to
  the same HEX, W3C contrast references (21:1, #767676 = 4.54, #777 = 4.48), malformed inputs.

## Tests (see PROJECT_STATUS.md for results)
- Vitest (116 new): parsers/serialisers with RFC 4180 edge cases and round trips, 100k-row CSV, 50k-element JSON,
  500-deep nesting, Unicode/emoji, error messages, `__proto__` keys, known SHA test vectors, UUID version/variant
  bits and uniqueness, Base64 RFC 4648 vectors, a 200-case randomized property test that diff output reconstructs
  both inputs, the Myers paper's minimality example, and a 100k-line diff performance bound.
- Playwright (desktop and mobile): every tool end to end, including downloaded file contents, binary Base64
  download, SHA vectors for text and an empty file, diff collapsing and unified-diff hunk header, and that no
  non-GET request is made.
- Bug found by tests and fixed: converting a CSV header named `__proto__` silently dropped the column.

## Known limitations / not verified
- Only Chromium was tested. Firefox/Safari word JSON.parse errors differently (the tool then shows the browser's
  message, possibly without a line number).
- No Web Workers: very large inputs (several MB) can briefly freeze the tab while converting.
- No streaming CSV: whole text is held in memory. No JSON path/query, YAML, or word-level/inline diff.
- Manual accessibility audit not done (Phase 6).

## Increment 9 additions: QR codes and format conversion (browser, nothing uploaded)

### `qr-generator` and `qr-reader`
- Generator: `qrcode-generator` 2.0.4 (MIT), forced byte mode with UTF-8 (its default drops the high byte of
  non-Latin characters; found by reading the source and covered by Unicode/emoji tests). Error correction L/M/Q/H;
  capacity is checked in bytes (`MAX_BYTES`) with the numbers in the error. Wi-Fi mode builds the `WIFI:` payload with
  `\ ; , : "` escaped. Download SVG (built from the module matrix, never from user text) or PNG (4-module quiet zone).
- Reader: `jsQR` 1.4.0 (Apache-2.0) on an image file only (the site's Permissions-Policy blocks the camera). The text is
  shown as text and never opened; URL and Wi-Fi payloads get a notice. Images over 25 megapixels are downscaled.
- Verification uses an independent decoder: every generated code is decoded by jsQR, for all four ECC levels, ASCII,
  Unicode and emoji, every payload length from 1 to 120 bytes, a 1,200-byte payload, an inverted image and a damaged
  code (ECC H). Finder patterns and size = 17 + 4 x version are checked structurally. Playwright generates a PNG
  in the browser and reads it back with the reader tool.
- Limits: reads one code per image; no camera; a failure to read does not prove the code is invalid.

### `data-format-converter` (JSON, YAML, TOML, XML)
- Libraries: `yaml` 2.9.1 (ISC), `smol-toml` 1.9.1 (BSD-3-Clause), the browser's `DOMParser` for XML (no dependency).
  JSON is the intermediate form, so any pair converts. Runs on the main thread (DOMParser is not available in workers);
  input is capped at 5 million characters.
- YAML output is written so that YAML 1.1 and 1.2 readers agree: strings such as `no`, `yes`, `on`, `2024-01-01`, `0o17`
  are quoted, and each result is re-parsed under both rules and compared before it is returned (otherwise everything is
  double-quoted). Measured with an independent reader: 29 cases (yes/no/on/off, octals, dates, `=`, `<<`, multi-line,
  emoji) read back identical with PyYAML 6.0.4 (YAML 1.1) and Python's `tomllib`
  (`frontend/scripts/verify_formats_with_python.py`). This found a real defect: `=` and `<<` unquoted are unreadable
  by PyYAML; those are now always quoted.
- YAML input: anchors expand (alias count capped at 100, so alias bombs fail), duplicate keys and multi-document files
  are errors with line and column, tags are not executed, timestamps stay strings.
- TOML: no `null`, top level must be a table, integers beyond 2^53 are refused by the parser rather than rounded; dates
  become strings written with milliseconds; keys can be reordered (plain values before tables). Output is verified by
  re-parsing.
- XML mapping (documented in the tool): attributes become `@name`, mixed text becomes `#text`, repeated elements become a
  list, `<a/>` becomes `""`, all values are text, comments and processing instructions are dropped, and mixed
  text/element order is not kept. Documents with `<!ENTITY` are refused (entity expansion attacks). Names must be valid
  XML names; control characters are refused.
- JSON numbers with more than 15 digits trigger a precision warning. Prototype-named keys (`__proto__`) stay data.
- Tests: `src/lib/convert/formats.test.ts` (70): tricky strings under both YAML versions, 300 random values through
  YAML and TOML, 200 random XML trees through JSON to XML and back, alias bomb, entity refusal, error positions.

## XML conversion: oracle and hostile input (2026-12-12)
- `src/lib/convert/xml.samples.json` holds 24 XML documents (attributes, mixed content, repeated elements, namespaces, CDATA,
  entities, Unicode, whitespace). `frontend/scripts/verify_xml_with_python.py` re-implements the documented mapping with
  Python `xml.etree.ElementTree` and compares it with the tool's JSON output: 24 samples, 0 mismatches.
- Hostile input (`xml.test.ts`, 10 tests): billion-laughs and external/parameter entities are refused or inert (the browser
  DOMParser never loads external resources); DOCTYPE with SYSTEM id; undefined entities; control characters; unclosed,
  empty and multi-root documents; a 2 MB attribute; 20,000 elements (parsed in under 5 s); 5,000-deep XML, JSON, YAML and
  JSON-to-XML. Depth is now capped at 200 levels in all converters with the message "The data is nested more than 200
  levels deep, which is not supported."

## Developer batch B (2026-12-12)
All run in the browser; nothing is uploaded.
- HMAC generator (`hmac-generator`): SHA-256/384/512 (SHA-1 labelled legacy), key as text, hex or Base64, output hex and Base64.
  Web Crypto rejects zero-length keys, so an empty key is replaced with one 0x00 byte, which gives the identical HMAC
  (keys are zero-padded). Oracle: Python `hmac`/`hashlib` fixtures (32 cases: RFC 4231 case 1 and 2, a 131-byte key, empty
  key, empty message, Unicode, binary) via `scripts/gen_dev_fixtures.py`; RFC 4231 case 1 and 2 SHA-256 values are also
  asserted verbatim in the unit and browser tests.
- Number base converter (`number-base-converter`): BigInt, bases 2-36, sign, `_` separators, a prefix only when it matches the
  base, fixed-width (8/16/32/64) two's complement views with "fits as signed/unsigned". Oracle: 518 cases generated by
  Python (`int(text, base)` plus an independent formatter and `n % 2**bits` patterns), including 2^64-1, negatives and 10^40.
  Limit: 2,000 digits; integers only.
- Password generator (`password-generator`): `crypto.getRandomValues` with rejection sampling over 32-bit words (no modulo
  bias), at least one character per chosen class, optional look-alike exclusion, Fisher-Yates shuffle using the same
  sampler. Tests: a fixed byte stream proves the biased tail is rejected; chi-square over 120,000 draws of 7 values (below the
  p = 0.001 limit); 500 generated passwords checked for length, class coverage and exclusion. No passphrase word list was
  added (no list with a clear licence was reviewed). The strength figure is an upper bound.
- Cron explainer (`cron-explainer`): cronstrue (English) + cron-parser, 5 fields only; Quartz symbols and 6/7-field forms
  are refused with a message. Day-of-month and day-of-week use the OR rule. Oracle: a stdlib brute-force reference
  (`scripts/gen_cron_fixtures.py`, 440 cases: 22 expressions x 5 zones x 4 start times). Python croniter was tried first and
  rejected because it returned wrong instants across DST. Result: 436 of 440 identical. The four known differences are
  asserted in the test by name: an autumn overlap (the tool runs once, the reference at both instants; 2 cases), a spring
  gap (the tool runs just after the gap, the reference skips it; 1 case), and Australia/Lord_Howe (30-minute DST) where
  cron-parser stops after the change and the tool says "Only 4 of 10 runs could be computed" (1 case).
- Text diff improvements: changed words inside a replaced line are underlined (`wordSegments`; lines over 400 tokens are not
  refined). The existing ignore-whitespace/case options and unified-diff download remain. Minimality is checked against GNU
  `diff --minimal` (`scripts/verify_diff_with_gnudiff.py`): 300 random pairs, 0 mismatches. Not delivered: a side-by-side view.
- Text diff speed (review defect D1): the algorithm needs 36 ms to refuse a 2,500-line total rewrite and about 141 ms for the
  worst case inside the 2,000-edit cap; the earlier "22 s" was Playwright's `fill()`. See `docs/SITE_UX.md`.

## Batch C additions (2026-12-12, browser, nothing uploaded)
- **JSON path query**: JSONPath (RFC 9535 subset: names, indexes, slices, wildcards, unions, `..`). Filters and functions are refused.
  2,880 queries agree with jsonpath-rfc9535 (values, normalised paths and order). Objects with whole-number keys are ordered by the
  browser first, which can reorder results.
- **JSON diff and patch**: RFC 6902 generator and applier. The applier matches `jsonpatch` on 900 random patches (284 succeed, 616
  are refused by both); the generator is checked by applying its output to the original (300 random pairs and edge cases). Arrays are
  compared position by position, so patches are exact but not always shortest. `__proto__` keys are handled as data.
- **CSV statistics**: per-column count, empty, distinct, sum, mean, median, quartiles (linear interpolation), min, max, population
  and sample standard deviation, using exact decimal arithmetic; text columns report lengths and most common values. 120 random CSV
  files match a Python fractions/decimal oracle. A column is numeric only if every non-empty cell is a plain number; decimal commas
  are not guessed.
- **HTML entities**: decoding is a port of the browser rules (Python `html.unescape`): the 2,231 WHATWG names including those without a
  semicolon, numeric references, the Windows-1252 remapping of 0x80-0x9F, invalid code points becoming U+FFFD; 1,900 cases match
  Python. Encoding writes `&amp; &lt; &gt; &quot; &#x27;` and optionally every non-ASCII character as `&#xHEX;`; lone surrogates are refused.
- **Unicode inspector**: code points, general category, UTF-8 and UTF-16 bytes, visible characters (Intl.Segmenter, so the result
  depends on the browser's Unicode version), NFC/NFD/NFKC/NFKD and escapes. Matches Python `unicodedata` on 300 code points and 400
  normalisation strings. No character-name table is shipped. Lists the first 5,000 code points.
- **File checksum verify**: SHA-1, SHA-256, SHA-384, SHA-512 (Web Crypto) against a pasted checksum; accepts bare hashes, spaced
  or colon-separated hashes and `sha256sum` / BSD-style lines; MD5 is not offered; SHA-1 is flagged weak. Files up to 100 MB because
  Web Crypto cannot stream. A match only proves the file equals what the checksum was made from.
- **Loan and EMI calculator**: level-payment loan with an exact rational payment, rounded half up to the cent, interest rounded each
  period, the last payment clears the balance. Nominal rate divided by payments per year; no fees, taxes or variable rates; an
  estimate, not financial advice. 156 loans (including 0 percent, one payment, weekly and yearly) match a Python Decimal
  implementation on every schedule row; the balance always ends at 0.00.


## QA sweep fixes (2026-12-12, bugfix engineer)

Source: `docs/QA_SWEEP.md`. Each fix has a test that fails on the previous code.

- **Number parsing (D2, `parseDecimal` in `src/lib/dev/units.ts`, shared by unit converter, percentage/discount/tip
  (`money.ts`, `calc.ts`), loan calculator and CSV statistics).** Rule, never guess:
  `1,5` and `1.5` are both 1.5; if both `,` and `.` appear the last one is the decimal mark and the other must be a
  valid thousands separator (`1,234.56`, `1.234,56`); repeated separators must be valid groups of three
  (`1,234,567`, `1.234.567`, `1 234 567`); a single comma before exactly three digits (`1,234`) is ambiguous and is
  refused with a message naming both readings (a leading `0`, as in `0,125`, is a decimal); `1,2,3`, `1,23,456`,
  `1,234.5,6` and the like show "Could not read this number". Underscores are ignored, an exponent may follow
  (`1,5e3`). Before this fix every comma was deleted, so `1,5` became 15. Number base converter: commas are rejected as
  invalid digits (already not silent). Date calculator has no decimal input.
- **Timestamp converter (D3):** `dateTextToEpoch` returns `usedZone`; the "No offset ... read as <zone>" note appears only
  when the text has no `Z` or numeric offset (otherwise "The offset in the text was used.").
- **JSON formatter (D6):** parse + format of a 3.7 MB array takes about 100 ms (Node), the 8 s freeze was the browser laying
  out an 5.8 MB, 280,000-line result textarea. `Output` (`src/tools/dev/parts.tsx`) now previews outputs over 300,000
  characters (first 100,000, cut at a line) and says so; Copy and Download use the full result. Inputs over 200,000
  characters show "Working..." first and format in a later task; above 1 MB a note warns it may take a few seconds. No
  worker: the computation is not the bottleneck. The 5 MB limit is unchanged.
- **Base64 (D7):** the source default was already standard Base64 with padding (RFC 4648 section 4); URL-safe and
  unpadded are explicit options and decoding accepts both. Tests and help text now state this. The QA output could not be
  reproduced from the source.
- **UUID v7 (D15):** RFC 9562 section 6.2 **method 1**: the 12 bits after the version nibble are a counter, seeded with 11
  random bits per new millisecond and incremented per value; on overflow or a backwards clock the timestamp is advanced,
  so output is strictly increasing. Tested over 10,000 values (real time and one frozen millisecond) plus version and
  variant bits.
- **Markdown preview (D14):** heading demotion (h1 -> h3) is intentional for the on-page preview (the page owns h1/h2) but
  was wrongly applied to the copied and downloaded HTML; those now keep the author's levels (`exportHtml`). Task-list
  checkboxes get `aria-label` ("Completed: text" / "Not completed: text") from a sanitiser hook, applied after DOMPurify.
- **Layout (D1):** the shared dev `Select` is `max-w-full` so long option text cannot widen the page at 360 px.
- **Drop guard (D12):** `src/lib/useDropGuard.ts`, mounted once in `Layout`, cancels file `dragover`/`drop` outside
  `[data-dropzone]` and native file inputs. Clipboard paste of files is not implemented.
- E2E: `frontend/e2e/qa-bugfixes.spec.ts`.

## Quick-win tools (2026-12-12): IMPLEMENTED locally, awaiting review

All browser-only, no new dependencies. Fixtures are generated by `frontend/src/lib/fixture-gen/quickwins.py` (Python standard
library only; algorithms written independently of the TypeScript).

- **Time zone converter** (`timezone-converter`, `lib/dev/timezone.ts`): wall-clock time in a zone to other zones with `Intl`.
  Reports non-existent (gap) and repeated (fold) local times; the user picks the earlier or later instant. Oracle: Python
  `zoneinfo` (tzdata 2026.6), 350 cases over 14 zones (260 normal, 45 gaps, 45 folds) around 2024-2026 transitions, checking
  classification, instants, local time, offset and day shift in 6 target zones. Limit: results follow the browser's own tz
  database, which can differ from tzdata for old or future rules.
- **BMI, discount, tip** (`bmi-calculator`, `discount-calculator`, `tip-calculator`, `lib/dev/money.ts`): exact rational
  arithmetic. BMI uses the exact lb/in definitions and WHO adult bands tested on the unrounded value (oracle: Python `Fraction`,
  308 cases incl. exact boundaries). Discount: each step rounded to cents half up, tax on the sale price (oracle: Python
  `decimal`, 300 + 150 cases). Tip/split: shares always add up exactly (300 cases). BMI is a screening number, not medical advice.
- **Text and encoding converters** (`lib/text/*`, UI `tools/text/Converters.tsx`): `text-hex-binary` (UTF-8; oracle `bytes.hex`,
  `binascii`), `morse-code` (ITU-R M.1677-1 table re-typed independently; unsupported characters are reported; `(` and `)` share
  a code), `caesar-cipher` (oracle `str.maketrans`, `codecs` rot13; all 26 shifts), `roman-numerals` (1..3999, strict; oracle: all
  3999 values from an independent builder plus 23 invalid forms), `number-to-words` (English, cardinal/ordinal, American/British,
  up to 24 digits; oracle: independent Python implementation, 321 values; no third-party package used), `slug-generator`
  (documented rules; oracle `unicodedata` + `re`), `string-escape` (JSON vs `json.dumps`; CSV vs `csv.writer`; SQL vs `sqlite3`;
  JavaScript verified by evaluating the escaped literal in Node `vm`, 300 random strings x 3 quotes x 2 modes; the SQL mode is
  labelled formatting only, not a security feature), `lorem-ipsum` (seeded mulberry32 checked against a Python port).
- **QR presets** (`qr-generator`, `lib/qr/presets.ts`): URL, vCard 3.0 (RFC 2426 escaping, tested with an RFC-reader written
  from the spec; CR/LF injection impossible), mailto (RFC 6068; oracle `urllib.parse.quote`), tel (RFC 3966 digits), sms (RFC 5724
  and `SMSTO:`), geo (RFC 5870). Every preset is decoded back with the existing jsQR reader in unit and Playwright tests.
  How a phone reacts to each type depends on its camera app.

Tests: 116 Vitest cases across 8 files (`lib/text/quickwin.test.ts` 44, `money` 12, `timezone` 10, `presets` 13,
`tools/quickwins.test.tsx` 11 and the image and PDF files below), Playwright `e2e/quickwins-a.spec.ts` and `quickwins-b.spec.ts`.
