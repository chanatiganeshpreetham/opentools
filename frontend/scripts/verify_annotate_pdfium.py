"""Independent placement check of Edit PDF output: PDFium (pypdfium2, dev-only, not shipped) and pypdf.

Usage (from frontend/):
    OT_ANNOT_DUMP=C:/tmp/annot npx vitest run src/lib/pdf/annotate/export.test.ts
    python scripts/verify_annotate_pdfium.py C:/tmp/annot

Every case has a page with a random MediaBox/CropBox/Rotate/UserUnit and three coloured squares (12 x 12 du, the first
unrotated, the others rotated) placed at random display positions. For each case the page is rendered with PDFium at
2 px per point and the centroid of each colour is compared with the intended centre. The first (unrotated) square's
size is compared too. Also, with pypdf: page count, MediaBox/CropBox/Rotate unchanged, and the original content streams
are still present byte-for-byte (decoded) between our first and last streams.
"""

import json
import sys
from pathlib import Path

import numpy as np
import pypdfium2 as pdfium
from pypdf import PdfReader

root = Path(sys.argv[1])
SCALE = 2.0
POS_TOL = 0.5  # pixels at 2 px per point (the plan's tolerance), i.e. 0.25 pt
fails: list[str] = []
stats = {"cases": 0, "markers": 0, "userunit_cases": 0, "worst_px": 0.0, "worst_size_px": 0.0}
by_rot: dict[int, int] = {}


def streams(page):
    c = page.get("/Contents")
    if c is None:
        return []
    c = c.get_object()
    if hasattr(c, "get_data"):
        return [c.get_data()]
    return [x.get_object().get_data() for x in c]


def centroid(img: np.ndarray, color: list[int]):
    c = np.array(color)
    d = np.abs(img[:, :, :3].astype(int) - c).max(axis=2)
    ys, xs = np.nonzero(d < 60)
    if len(xs) < 4:
        return None
    w = (60 - d[ys, xs]).astype(float)
    return (xs * w).sum() / w.sum() + 0.5, (ys * w).sum() / w.sum() + 0.5, xs.min(), xs.max(), ys.min(), ys.max(), len(xs)


for jf in sorted(root.glob("case-*.json")):
    name = jf.stem
    meta = json.loads(jf.read_text())
    pdf = root / f"{name}.pdf"
    src = root / f"{name}-src.pdf"
    stats["cases"] += 1
    uu = meta["userUnit"]
    by_rot[meta["rotate"]] = by_rot.get(meta["rotate"], 0) + 1
    if uu != 1:
        stats["userunit_cases"] += 1
    doc = pdfium.PdfDocument(str(pdf))
    page = doc[0]
    try:
        bm = page.render(scale=SCALE, rev_byteorder=False)
    except Exception as e:  # noqa: BLE001
        fails.append(f"{name}: PDFium could not render ({e}); page size {page.get_size()} spec {meta['spec']}")
        continue
    img = np.asarray(bm.to_pil().convert("RGB"))
    h, w = img.shape[:2]
    # PDFium works in points (UserUnit is not applied); our display units are points times UserUnit
    k = SCALE / uu if uu != 1 else SCALE
    ew, eh = meta["dispW"] * k, meta["dispH"] * k
    if abs(w - ew) > 1.5 or abs(h - eh) > 1.5:
        fails.append(f"{name}: PDFium page is {w}x{h}px, expected {ew:.1f}x{eh:.1f} (userUnit {uu}, rotate {meta['rotate']})")
        continue
    for i, m in enumerate(meta["markers"]):
        stats["markers"] += 1
        c = centroid(img, m["color"])
        ex, ey = m["cx"] * k, m["cy"] * k
        if c is None:
            fails.append(f"{name}: marker {i} not found in the PDFium render")
            continue
        err = max(abs(c[0] - ex), abs(c[1] - ey))
        stats["worst_px"] = max(stats["worst_px"], err)
        if err > POS_TOL:
            fails.append(f"{name}: marker {i} centroid off by {err:.2f}px (got {c[0]:.2f},{c[1]:.2f} want {ex:.2f},{ey:.2f}) {meta['spec']}")
        if i == 0:
            wpx, hpx = c[3] - c[2] + 1, c[5] - c[4] + 1
            want = m["size"] * k
            e2 = max(abs(wpx - want), abs(hpx - want))
            stats["worst_size_px"] = max(stats["worst_size_px"], e2)
            if e2 > 1.5:
                fails.append(f"{name}: marker 0 is {wpx}x{hpx}px, expected {want:.1f}")
    # pypdf structure
    a, b = PdfReader(str(src)), PdfReader(str(pdf))
    if len(a.pages) != len(b.pages):
        fails.append(f"{name}: page count changed")
    pa, pb = a.pages[0], b.pages[0]
    for key in ("/MediaBox", "/CropBox", "/Rotate", "/UserUnit"):
        va = [float(x) for x in pa[key]] if key in pa and key in ("/MediaBox", "/CropBox") else pa.get(key)
        vb = [float(x) for x in pb[key]] if key in pb and key in ("/MediaBox", "/CropBox") else pb.get(key)
        if va != vb:
            fails.append(f"{name}: {key} changed {va} -> {vb}")
    sa, sb = streams(pa), streams(pb)
    if sa:
        if len(sb) != len(sa) + 3 or sb[1 : 1 + len(sa)] != sa:
            fails.append(f"{name}: original content streams are not kept intact (src {len(sa)}, out {len(sb)})")
        elif sb[0].strip() != b"q" or sb[len(sa) + 1].strip() != b"Q":
            fails.append(f"{name}: wrapper streams are not q ... Q")
    elif not sb:
        fails.append(f"{name}: no content added")

print(json.dumps(stats), "rotations:", by_rot)
if fails:
    print(f"{len(fails)} FAILURES")
    for f in fails[:30]:
        print(" -", f)
    sys.exit(1)
print("ALL OK")
