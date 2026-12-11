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
