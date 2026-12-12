"""Independent cross-check of cropPdf using pypdf: displayed margins must equal the requested screen margins.

Usage: write crop outputs named rot<angle>.pdf (cropped with top=10,right=20,bottom=30,left=40 pt from a 300x500 page
with that /Rotate) into a directory, then:  python scripts/verify_crop_pypdf.py <dir>
"""
import sys
from pathlib import Path

from pypdf import PdfReader

W = H = None


def display(pt, rot, w, h):
    x, y = pt
    return {0: (x, y), 90: (y, w - x), 180: (w - x, h - y), 270: (h - y, x)}[rot]


ok = True
for f in sorted(Path(sys.argv[1]).glob("rot*.pdf")):
    page = PdfReader(str(f)).pages[0]
    rot = int(page.get("/Rotate", 0)) % 360
    m, c = page.mediabox, page.cropbox
    w, h = float(m.width), float(m.height)
    pts = [display((float(c.left - m.left), float(c.bottom - m.bottom)), rot, w, h), display((float(c.right - m.left), float(c.top - m.bottom)), rot, w, h)]
    dw, dh = (w, h) if rot in (0, 180) else (h, w)
    x0, x1 = sorted(p[0] for p in pts)
    y0, y1 = sorted(p[1] for p in pts)
    got = dict(left=x0, right=dw - x1, bottom=y0, top=dh - y1)
    want = dict(top=10, right=20, bottom=30, left=40)
    good = all(abs(got[k] - want[k]) < 1e-6 for k in want)
    ok &= good
    print(f.name, "rotation", rot, got, "OK" if good else "MISMATCH")
sys.exit(0 if ok else 1)
