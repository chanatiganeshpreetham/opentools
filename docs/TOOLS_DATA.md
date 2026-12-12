# Spreadsheet and data tools

All three tools run in your browser (processing mode `browser`). Nothing is uploaded. Work runs in a Web Worker
(`src/lib/data/data.worker.ts`), so a large file does not freeze the page, and can be cancelled by starting over.

| Tool id | Name | Input | Output |
|---------|------|-------|--------|
| `xlsx-to-csv` | Excel to CSV | `.xlsx` | one CSV, or a ZIP with one CSV per sheet |
| `csv-to-xlsx` | CSV to Excel | one or more CSV/TSV files | `.xlsx` (one sheet per file) |
| `remove-duplicates` | Remove duplicate rows | CSV or `.xlsx` | CSV, or `.xlsx` for `.xlsx` input |

## Limits (enforced, with the numbers in the error message)
File 25 MB; 200,000 rows and 100 columns per sheet; 20 sheets (or 20 CSV files); 2,000 ZIP entries; 200 MB when
unpacked; 32,767 characters per cell (Excel's limit; longer cells are refused, never truncated). `src/lib/data/limits.ts`.

## Decompression-bomb guard
An `.xlsx` is a ZIP file. Before it is parsed, `src/lib/data/zipGuard.ts` checks the entry count from the ZIP
directory and then inflates the archive in streaming mode and counts the bytes that actually come out, stopping at
the limit. Sizes declared in ZIP headers are attacker controlled and are not trusted; a test lies in the headers
(declared 10 bytes, real 3 MB) and is still stopped.

## Excel to CSV: what the output means
- Values only. Formulas give the last value Excel saved; nothing is recalculated.
- Numbers keep the exact text stored in the file (read with the library's number parsing turned into a pass-through),
  so `0.3`, `1e-06` and 13-digit numbers are not re-rounded. Cell formats (percent, currency, `0.00`) are NOT applied.
- Dates: ISO `YYYY-MM-DD`; `YYYY-MM-DD HH:MM:SS` when there is a time. The 1900 and 1904 date systems are handled
  (the 1900 leap-year bug date 1900-03-01 is covered by a fixture). No time-zone conversion happens.
- Booleans are `TRUE`/`FALSE`. Hidden sheets ARE included. Merged cells: only the top-left cell has a value.
- Line breaks inside cells become LF. Rows are padded to the widest row. CSV: comma (or semicolon, tab, pipe),
  CRLF line ends, RFC 4180 quoting, optional BOM (on by default so Excel reads UTF-8), optional formula protection
  (prefixes `'` before cells starting with `= + - @`).
- Not supported: `.xls`, `.xlsb`, `.xlsm` macros, password-protected files (rejected with a message).

## CSV to Excel
- Strings are always written as text cells. A cell such as `=SUM(A1)` is text, not a formula (checked in the written
  XML and with openpyxl, which reports data type `s`).
- "Keep every cell as text" is the default. "Store plain numbers as numbers" converts only values that print back
  identically (no leading zero, no `+`, no exponent, no trailing zeros, at most 15 digits), so `007`, `1.50`,
  `1e3` and 19-digit IDs always stay text. Dates are never converted (a CSV date is ambiguous).
- Encoding: UTF-8 (BOM removed), UTF-16 by BOM, otherwise Windows-1252, and the result says when it fell back.
- Delimiter detected automatically (and reported) or chosen. Sheet names follow Excel's rules (31 characters, no
  `[]:*?/\`, unique ignoring case, not "History").
- Control characters XML cannot hold are removed and counted in a note. Trailing empty columns are not stored in an `.xlsx`.
- Library defect found by our tests and worked around: write-excel-file 4.1.1 silently drops text equal to an
  `Object.prototype` member name (`__proto__`, `constructor`, `toString`, ...) and writes a corrupt file. We write a
  placeholder and restore the text in `sharedStrings.xml` (`src/lib/data/xlsxWrite.ts`); a test asserts the defect still
  exists so the workaround can be removed when the library is fixed.

## Remove duplicate rows
- Compare whole rows or chosen columns; optional ignore case, trim spaces, Unicode normalisation (NFC); keep first or last.
- Exact by default: `007` and `7` differ. Keys are length-prefixed, so ("ab","c") never equals ("a","bc").
- The result lists the removed input row numbers (first 50). For `.xlsx` only the chosen sheet is written, with values only.

## Verification (measured)
- `src/lib/data/data.test.ts` (52), `dedupe.test.ts` (11), `jobs.test.ts` (3).
- Fixtures are written by an independent library (openpyxl 3.1.5, `frontend/scripts/make_xlsx_fixtures.py`) with
  adversarial content (leading zeros, 19-digit text, emoji/CJK, quotes and newlines, formula-looking text, merged cell,
  hidden sheet, prototype-named strings, 1904 workbook, a formula with a cached value). Each sheet's CSV equals the
  committed expected CSV byte for byte.
- Our `.xlsx` output was re-read with openpyxl (`frontend/scripts/verify_xlsx_with_openpyxl.py`): all text cells
  are type `s`, none is a formula, numbers are type `n` only in numbers mode.
- Property test: 300 seeded random CSV tables survive CSV to XLSX to CSV unchanged; dedupe is compared against a
  brute-force O(n^2) reference on 300 random tables; 100,000 rows deduplicate in under 2 s.
- Playwright (`e2e/data-tools.spec.ts`): downloads are re-parsed; one sheet equals the expected CSV byte for byte.

## Known limitations
Large files are limited by browser memory (the 25 MB / 200,000 row limits are caps, not measured performance
guarantees; no large-file benchmark was run). Number cells are written as the shortest JavaScript representation.
Styles, column widths, formulas, charts and images are not read or written.

## Batch B: merge, split, clean, sort and filter, compare (browser only, nothing uploaded)
All five read CSV or one sheet of an .xlsx and write CSV, .xlsx or (split) a ZIP, through the same worker as the other
spreadsheet tools. Pure functions live in `src/lib/data/tableOps.ts`; every cell is treated as text.

- Merge (`merge-spreadsheets`): stacks rows from 2 or more files. By header name (union of columns, missing cells left
  empty) or by position. If the columns differ the tool lists every difference and the Merge button stays disabled until
  the user ticks a confirmation. Duplicate header names inside one file make name matching an error (never guessed).
- Split (`split-spreadsheet`): by rows per file or by distinct values of a column (at most 500 files). The header is repeated in
  every part. File names from cell values are made safe (`/`, `..`, reserved names) and de-duplicated ignoring case.
- Clean (`clean-spreadsheet`): trim, collapse spaces, normalise line endings, remove empty rows or columns, UPPER/lower case,
  literal find and replace (not a regular expression), drop and rename columns. Shows a live changed-cell count and the
  first 50 rows. The counts and idempotence are tested.
- Sort and filter (`sort-filter-spreadsheet`): one filter (contains, equals, number greater/less, empty, not empty) and one
  sort key (text, natural, number, ISO date). Blanks are always last, in both directions; values that do not parse as the
  chosen type come after those that do; the sort is stable. Only ISO dates (YYYY-MM-DD, optional time) are understood;
  other formats are not guessed. Text order uses `Intl.Collator` with the language the user types.
- Compare (`compare-spreadsheets`): two files, columns matched by name, rows by a key column. Reports added rows, removed
  rows and changed cells; duplicate keys in either file are an error. Columns present in only one file are not compared.

Verification (measured, 2026-12-12):
- `tableOps.test.ts`: 20 tests, including property tests: merge row conservation and header placement (200 random sets of
  tables), clean idempotence and changed-cell recount (200), sort permutation, order and stability (300), and "apply the
  reported differences to file A and get file B" (200 random pairs).
- Independent oracle: `frontend/scripts/verify_sort_with_python.py` re-implements the documented sort rules in Python and
  compared 300 random sorts (number, date and text keys, ascending and descending, two keys): 0 mismatches. It uses single
  ASCII letters for text, so locale collation itself is checked only by the Swedish/English unit test.
- `e2e/data-batch-b.spec.ts`: 6 scenarios on desktop and mobile (12 runs) reading the downloaded files, including the ZIP.

Not verified / limits: no large-file timing was run for these tools; an .xlsx input loses formatting, formulas and
sheets other than the one chosen; merge by position uses the first file's header names.
