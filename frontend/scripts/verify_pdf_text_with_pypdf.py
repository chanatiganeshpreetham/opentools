"""Cross-check OpenTools' PDF text extraction (pdf.js) against pypdf (an independent implementation).

Usage (from frontend/, using the backend venv that already contains pypdf):
    OT_PDF_DUMP=C:/tmp/pdfdump npx vitest run src/lib/pdf/text.test.ts
    python scripts/verify_pdf_text_with_pypdf.py C:/tmp/pdfdump

For every PDF, each page's WORD SET (split on whitespace) must be equal in both extractors. Word order and
line breaks are allowed to differ. Exit code 1 on any mismatch.
"""

import json
import sys
from pathlib import Path

from pypdf import PdfReader

root = Path(sys.argv[1])
ours = json.loads((root / "ours.json").read_text(encoding="utf-8"))
bad = 0
pages_checked = 0
for name, pages in ours.items():
    reader = PdfReader(str(root / f"{name}.pdf"))
    theirs = [(p.extract_text() or "") for p in reader.pages]
    if len(theirs) != len(pages):
        bad += 1
        print("PAGE COUNT", name, len(theirs), len(pages))
        continue
    for i, (a, b) in enumerate(zip(pages, theirs, strict=True), start=1):
        pages_checked += 1
        wa, wb = set(a.split()), set(b.split())
        if wa != wb:
            bad += 1
            print(f"MISMATCH {name} page {i}: only pdf.js={sorted(wa - wb)} only pypdf={sorted(wb - wa)}")
print(f"{len(ours)} PDFs, {pages_checked} pages, {bad} mismatches")
sys.exit(1 if bad else 0)
