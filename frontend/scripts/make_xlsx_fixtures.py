"""Generate the spreadsheet test fixtures with an INDEPENDENT writer (openpyxl).

Dev-only tool (openpyxl is not a runtime dependency; `pip install openpyxl==3.1.5`). Run from
frontend/:

    python scripts/make_xlsx_fixtures.py

It writes .xlsx files and the hand-specified expected CSV into
frontend/src/lib/data/fixtures/. The expected CSV is produced from the Python values
below, NOT by parsing the .xlsx, so it is an oracle for the TypeScript reader.

Expected-CSV conventions (documented in docs/TOOLS_DATA.md): comma delimiter, CRLF line
ends, RFC 4180 quoting, no BOM, ISO dates, numbers exactly as stored (Python repr).
"""

import datetime as dt
import io
import re
import zipfile
from pathlib import Path

from openpyxl import Workbook
from openpyxl.utils.datetime import CALENDAR_MAC_1904

OUT = Path(__file__).resolve().parents[1] / "src" / "lib" / "data" / "fixtures"


def csv_cell(v: object) -> str:
    if v is None:
        return ""
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    if isinstance(v, dt.datetime):
        if v.time() == dt.time(0):
            return v.date().isoformat()
        return v.strftime("%Y-%m-%d %H:%M:%S")
    if isinstance(v, dt.date):
        return v.isoformat()
    s = repr(v) if isinstance(v, float) else str(v)
    if any(c in s for c in ',"\r\n') or s != s.strip():
        return '"' + s.replace('"', '""') + '"'
    return s


def csv_rows(rows: list[list[object]]) -> str:
    width = max(len(r) for r in rows)
    lines = [",".join(csv_cell(c) for c in (list(r) + [None] * (width - len(r)))) for r in rows]
    return "\r\n".join(lines)


def text_cell(ws, ref: str, value: str) -> None:  # type: ignore[no-untyped-def]
    """Store a string that openpyxl would otherwise treat as a formula."""
    ws[ref] = value
    ws[ref].data_type = "s"


def build_adversarial() -> tuple[bytes, str, str]:
    wb = Workbook()
    ws = wb.active
    ws.title = "Data"
    rows: list[list[object]] = [
        ["id", "text", "amount", "date", "flag"],
        [1, "plain", 12.5, dt.date(2024, 3, 10), True],
        [2, 'comma, "quote" and\nnewline', 12345.6789, dt.datetime(2024, 3, 10, 14, 30, 5), False],
        ["007", "日本語 😀 café", 1234567890123, dt.date(1900, 3, 1), True],
        [4, "=SUM(A1)", -0.5, None, None],
        [],
        ["1234567890123456789", "  leading and trailing  ", 0.000001, dt.date(2038, 1, 19), None],
        [None, "", 3, dt.datetime(1999, 12, 31, 23, 59, 59), True],
    ]
    for r, row in enumerate(rows, start=1):
        for c, v in enumerate(row, start=1):
            if v is None:
                continue
            ref = ws.cell(row=r, column=c).coordinate
            if isinstance(v, str):
                text_cell(ws, ref, v)
            else:
                ws[ref] = v
    ws["F2"] = "=A2+1"  # formula; a cached value is patched in below
    rows[1].append(3)  # cached value 3 is patched in; expected CSV carries it
    ws["A10"] = "merged"
    ws.merge_cells("A10:B10")
    rows.append([])  # row 9 is empty
    rows.append(["merged", None])  # A10 (merged A10:B10; B10 is empty)
    hidden = wb.create_sheet("Hidden")
    hidden["A1"] = "secret"
    hidden["B1"] = 42
    hidden.sheet_state = "hidden"
    proto = wb.create_sheet("Proto")
    for row in [["__proto__", "constructor", "toString"], ["hasOwnProperty", "valueOf", "x"]]:
        proto.append(row)
    second = wb.create_sheet("Second sheet")
    second.append(["a", "b"])
    second.append([1, 2])
    buf = io.BytesIO()
    wb.save(buf)
    patched = patch_cached_formula(buf.getvalue())
    expected_main = csv_rows(rows)
    expected_second = csv_rows([["a", "b"], [1, 2]])
    return patched, expected_main, expected_second


def patch_cached_formula(data: bytes) -> bytes:
    """openpyxl writes formulas without cached results; Excel always writes them. Add one."""
    src = zipfile.ZipFile(io.BytesIO(data))
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as dst:
        for item in src.infolist():
            body = src.read(item.filename)
            if item.filename == "xl/worksheets/sheet1.xml":
                text = body.decode("utf-8")
                patched = re.sub(
                    r"(<c r=\"F2\"[^>]*>)<f>A2\+1</f><v\s*/>", r"\1<f>A2+1</f><v>3</v>", text
                )
                patched = re.sub(
                    r"(<c r=\"F2\"[^>]*>)<f>A2\+1</f><v></v>", r"\1<f>A2+1</f><v>3</v>", patched
                )
                if patched == text:  # fall back: formula without any <v> element
                    patched = re.sub(
                        r"(<c r=\"F2\"[^>]*>)<f>A2\+1</f>", r"\1<f>A2+1</f><v>3</v>", text
                    )
                assert patched != text, "could not patch cached value"
                body = patched.encode("utf-8")
            dst.writestr(item, body)
    return out.getvalue()


def build_1904() -> tuple[bytes, str]:
    wb = Workbook()
    wb.epoch = CALENDAR_MAC_1904
    ws = wb.active
    ws.title = "Mac"
    rows: list[list[object]] = [
        ["when", "n"],
        [dt.date(2024, 3, 10), 1],
        [dt.datetime(1904, 1, 1, 6, 0, 0), 2],
        [dt.date(1999, 12, 31), 3],
    ]
    for row in rows:
        ws.append(row)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue(), csv_rows(rows)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    main_x, main_csv, second_csv = build_adversarial()
    (OUT / "adversarial.xlsx").write_bytes(main_x)
    (OUT / "adversarial.Data.csv").write_bytes(main_csv.encode("utf-8"))
    (OUT / "adversarial.Second sheet.csv").write_bytes(second_csv.encode("utf-8"))
    (OUT / "adversarial.Hidden.csv").write_bytes(b"secret,42")
    proto_csv = csv_rows([["__proto__", "constructor", "toString"], ["hasOwnProperty", "valueOf", "x"]])
    (OUT / "adversarial.Proto.csv").write_bytes(proto_csv.encode("utf-8"))
    mac_x, mac_csv = build_1904()
    (OUT / "date1904.xlsx").write_bytes(mac_x)
    (OUT / "date1904.Mac.csv").write_bytes(mac_csv.encode("utf-8"))
    print("wrote fixtures to", OUT)


if __name__ == "__main__":
    main()
