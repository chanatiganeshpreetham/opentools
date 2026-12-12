"""Cross-check the visual organiser's export against pypdf (an independent PDF implementation).

Usage (from frontend/, with the backend venv that has pypdf):
    OT_ORGANIZE_DUMP=C:/tmp/org npx vitest run src/lib/pdf/organize.export.test.ts
    python scripts/verify_organize_with_pypdf.py C:/tmp/org

For every case-NNN.pdf / case-NNN.json (the organise steps as the tool made them) it asserts, reading the SOURCE
files and the output only through pypdf:
  - page count equals the number of items;
  - the text on each output page equals the text of the source page it should come from (blank pages: no text);
  - effective rotation = source /Rotate (inherited ones included) + extra turns, modulo 360 (blank pages: only the extra turns);
  - MediaBox and CropBox equal the source page's (blank pages: width and height equal the recorded size, and that
    size is the displayed size of some source page in either orientation, or A4 when no real page is left);
  - web links on a page are kept, links to other pages are gone, and no page object exists outside the page tree;
  - the output has no AcroForm and no Outlines (documented limitation) and parses in strict mode.
"""

import json
import sys
from pathlib import Path

from pypdf import PdfReader

root = Path(sys.argv[1])
fails: list[str] = []


def check(cond, msg):
    if not cond:
        fails.append(msg)


def box(b):
    return tuple(round(float(x), 3) for x in (b.left, b.bottom, b.right, b.top))


sources = {}
for p in sorted(root.glob("src-*.pdf")):
    sources[int(p.stem.split("-")[1])] = PdfReader(str(p))
src_text = {f: [(pg.extract_text() or "").strip() for pg in r.pages] for f, r in sources.items()}

shown = set()  # displayed sizes of all source pages, both orientations
for r in sources.values():
    for pg in r.pages:
        w, h = float(pg.cropbox.width), float(pg.cropbox.height)
        if pg.rotation % 180:
            w, h = h, w
        shown.add((round(w, 3), round(h, 3)))
        shown.add((round(h, 3), round(w, 3)))


def uri_count(page):
    n = 0
    for a in page.get("/Annots") or []:
        a = a.get_object()
        act = a.get("/A")
        if act is not None and act.get_object().get("/S") == "/URI":
            n += 1
    return n


def internal_count(page):
    n = 0
    for a in page.get("/Annots") or []:
        a = a.get_object()
        act = a.get("/A")
        if "/Dest" in a or (act is not None and act.get_object().get("/S") == "/GoTo"):
            n += 1
    return n


def stray_pages(r):
    ids = set(r.xref.get(0, {}).keys()) | set(r.xref_objStm.keys())
    tree = {pg.indirect_reference.idnum for pg in r.pages}
    stray = 0
    for i in ids:
        try:
            o = r.get_object(i)
        except Exception:
            continue
        if hasattr(o, "get") and o.get("/Type") == "/Page" and i not in tree:
            stray += 1
    return stray


cases = sorted(root.glob("case-*.pdf"))
pages_total = blank_total = rot_nonzero = 0
for pdf in cases:
    exp = json.loads(pdf.with_suffix(".json").read_text())
    name = pdf.stem
    out = PdfReader(str(pdf), strict=True)
    check(len(out.pages) == len(exp), f"{name}: page count {len(out.pages)} != {len(exp)}")
    check("/AcroForm" not in out.trailer["/Root"], f"{name}: AcroForm present")
    check("/Outlines" not in out.trailer["/Root"], f"{name}: Outlines present")
    check(stray_pages(out) == 0, f"{name}: stray page objects")
    for k, (item, pg) in enumerate(zip(exp, out.pages)):
        where = f"{name} page {k + 1}"
        pages_total += 1
        text = (pg.extract_text() or "").strip()
        check(internal_count(pg) == 0, f"{where}: internal link survived")
        if item["blank"]:
            blank_total += 1
            check(text == "", f"{where}: blank page has text {text!r}")
            check(pg.rotation % 360 == item["delta"], f"{where}: blank rotation {pg.rotation} != {item['delta']}")
            check(
                abs(float(pg.mediabox.width) - item["width"]) < 0.01
                and abs(float(pg.mediabox.height) - item["height"]) < 0.01,
                f"{where}: blank size {pg.mediabox.width}x{pg.mediabox.height} != {item['width']}x{item['height']}",
            )
            check(
                (round(item["width"], 3), round(item["height"], 3)) in shown
                or (not any(not i["blank"] for i in exp) and (item["width"], item["height"]) == (595, 842)),
                f"{where}: blank size is not the size of any source page",
            )
            continue
        src = sources[item["file"]].pages[item["page"]]
        check(text == src_text[item["file"]][item["page"]], f"{where}: text {text!r} != source {src_text[item['file']][item['page']]!r}")
        want = (src.rotation + item["delta"]) % 360
        if want:
            rot_nonzero += 1
        check(pg.rotation % 360 == want, f"{where}: rotation {pg.rotation} != {want}")
        check(box(pg.mediabox) == box(src.mediabox), f"{where}: MediaBox changed")
        check(box(pg.cropbox) == box(src.cropbox), f"{where}: CropBox changed")
        check(uri_count(pg) == uri_count(src), f"{where}: web links {uri_count(pg)} != {uri_count(src)}")

for f in fails[:40]:
    print("FAIL", f)
print(
    f"pypdf cross-check: {len(cases)} organised files, {pages_total} pages ({blank_total} blank, "
    f"{rot_nonzero} with non-zero effective rotation), {len(fails)} failures"
)
sys.exit(1 if fails else 0)
