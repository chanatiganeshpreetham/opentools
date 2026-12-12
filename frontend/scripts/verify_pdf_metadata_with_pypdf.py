"""Cross-check OpenTools' PDF metadata strip/edit against pypdf (independent implementation).

Usage (from frontend/, with the backend venv that has pypdf):
    OT_PDFMETA_DUMP=C:/tmp/pdfmeta npx vitest run src/lib/pdf/metadata.test.ts
    python scripts/verify_pdf_metadata_with_pypdf.py C:/tmp/pdfmeta

Asserts: original has Info and XMP; stripped has no /Info, no catalog /Metadata, no /PieceInfo, no page /Metadata,
and the same page count and extracted text; edited has the new Title, no Author, no XMP, the same text.
"""

import sys
from pathlib import Path

from pypdf import PdfReader

root = Path(sys.argv[1])
fails = []


def check(cond, msg):
    if not cond:
        fails.append(msg)


def text(r):
    return [p.extract_text() for p in r.pages]


o = PdfReader(str(root / "original.pdf"))
s = PdfReader(str(root / "stripped.pdf"))
e = PdfReader(str(root / "edited.pdf"))
check(o.metadata is not None and o.metadata.get("/Author") == "SECRETAUTHOR", "original lacks Info")
check("/Metadata" in o.trailer["/Root"], "original lacks XMP")
check(s.metadata is None, "stripped still has Info")
check("/Info" not in s.trailer, "stripped trailer has /Info")
for key in ("/Metadata", "/PieceInfo"):
    check(key not in s.trailer["/Root"], f"stripped catalog has {key}")
check(all("/Metadata" not in p and "/PieceInfo" not in p for p in s.pages), "stripped page has /Metadata or /PieceInfo")
check(len(s.pages) == len(o.pages) == 2, "page count changed")
check(text(s) == text(o), "stripped text differs")
check(e.metadata.get("/Title") == "Edited \u2713", f"edited title is {e.metadata.get('/Title')!r}")
check("/Author" not in e.metadata, "edited still has Author")
check(e.metadata.get("/Keywords") == "k1, k2", "edited lost Keywords")
check("/Metadata" not in e.trailer["/Root"], "edited still has XMP")
check(text(e) == text(o), "edited text differs")
for f in fails:
    print("FAIL", f)
print(f"pypdf cross-check: {len(fails)} failures")
sys.exit(1 if fails else 0)
