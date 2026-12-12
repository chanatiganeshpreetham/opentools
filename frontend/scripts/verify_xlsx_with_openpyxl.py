"""Re-read an .xlsx produced by OpenTools with openpyxl (independent reader) and print every cell.

Dev-only (pip install openpyxl==3.1.5). Usage: python scripts/verify_xlsx_with_openpyxl.py file.xlsx
Prints one line per cell: sheet!ref type value. data_type 's' = text, 'n' = number, 'f' = FORMULA.
Exit code 1 if any cell is a formula (OpenTools must never create formulas from CSV text).
"""

import sys

from openpyxl import load_workbook

wb = load_workbook(sys.argv[1])
formulas = 0
for ws in wb.worksheets:
    for row in ws.iter_rows():
        for c in row:
            if c.value is None:
                continue
            if c.data_type == "f":
                formulas += 1
            print(f"{ws.title}!{c.coordinate}\t{c.data_type}\t{c.value!r}")
sys.exit(1 if formulas else 0)
