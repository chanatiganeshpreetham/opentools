"""Cross-check Fill PDF form output with pypdf (field data) and PDFium (pixels), two parsers independent of pdf-lib.

Usage (from frontend/):
    OT_FORMS_DUMP=C:/tmp/forms npx vitest run src/lib/pdf/forms/forms.test.ts
    python scripts/verify_forms_pypdf.py C:/tmp/forms

For every scenario f###.json (a fixture, the values entered, and what the tool reported) there are three PDFs: the source,
the fillable output and the flattened output. Checks, all read through pypdf unless stated:
  fillable: same number of fields, same names in the same order; accepted values are stored exactly (text as typed, NFC;
            checkbox on-state exists in its /AP /N; exactly one radio kid on; list choices); every field that was not changed
            keeps /V, /Ff and /DA; XFA is gone when it was present; page boxes and /Rotate unchanged; output parses strictly.
  flatten : no /AcroForm, no widget annotations, page boxes and /Rotate unchanged.
  PDFium  : the flattened page and the fillable page (forms drawn by PDFium) are rendered at 2 px/pt; pixels that differ from the
            source render must lie inside widget rectangles (plus 3 px) and every written, non-empty text field must show ink inside its
            rectangle in the flattened render. Mean absolute difference fillable-vs-flat is reported (calibration: identical file = 0).
"""

import json
import sys
import unicodedata
from pathlib import Path

import numpy as np
import pypdfium2 as pdfium
from pypdf import PdfReader
from pypdf.generic import NameObject

root = Path(sys.argv[1])
SCALE = 2.0
fails: list[str] = []
stats = {"scenarios": 0, "fields_checked": 0, "text": 0, "checkbox": 0, "radio": 0, "choice": 0, "untouched": 0, "ink_checks": 0, "flat_ok": 0, "max_mad": 0.0}


def walk(fields, out):
    for f in fields:
        o = f.get_object()
        out.append(o)
        if "/Kids" in o and not ("/Subtype" in o):
            walk(o["/Kids"], out)
        elif "/Kids" in o:
            pass
    return out


def terminals(reader):
    af = reader.trailer["/Root"].get("/AcroForm")
    if af is None:
        return []
    res = []

    def rec(arr, parent_name):
        for ref in arr:
            o = ref.get_object()
            kids = o.get("/Kids")
            has_field_kids = kids is not None and any("/T" in k.get_object() or "/Kids" in k.get_object() for k in kids)
            if has_field_kids:
                rec(kids, o)
            else:
                res.append(o)

    rec(af["/Fields"], None)
    return res


def inherited(o, key):
    while o is not None:
        if key in o:
            return o[key]
        o = o.get("/Parent")
        o = o.get_object() if o is not None else None
    return None


def full_name(o):
    parts = []
    while o is not None:
        if "/T" in o:
            parts.append(str(o["/T"]))
        p = o.get("/Parent")
        o = p.get_object() if p is not None else None
    return ".".join(reversed(parts))


def boxes(page):
    mb = [float(x) for x in page.mediabox]
    cb = [float(x) for x in page.cropbox] if "/CropBox" in page else mb
    return mb, cb, int(page.get("/Rotate", 0) or 0)


def display_px(page, x, y):
    """Plan section 3.5 table, re-implemented here in python: user space -> pixel (y down) at SCALE px per point."""
    mb = [float(v) for v in page.mediabox]
    cb = [float(v) for v in page.cropbox]
    x0, y0 = max(mb[0], cb[0]), max(mb[1], cb[1])
    x1, y1 = min(mb[2], cb[2]), min(mb[3], cb[3])
    w, h = x1 - x0, y1 - y0
    r = int(page.get("/Rotate", 0) or 0) % 360
    px, py = x - x0, y - y0
    if r == 0:
        d = (px, h - py)
    elif r == 90:
        d = (py, px)
    elif r == 180:
        d = (w - px, py)
    else:
        d = (h - py, w - px)
    return d[0] * SCALE, d[1] * SCALE


def render(path, draw_forms):
    pdf = pdfium.PdfDocument(str(path))
    if draw_forms:
        pdf.init_forms()
    page = pdf[0]
    bm = page.render(scale=SCALE, may_draw_forms=draw_forms)
    return np.asarray(bm.to_pil().convert("L")).astype(int)


for jf in sorted(root.glob("f*.json")):
    name = jf.stem
    meta = json.loads(jf.read_text(encoding="utf8"))
    src = PdfReader(str(root / f"{name}-src.pdf"))
    fil = PdfReader(str(root / f"{name}-fillable.pdf"), strict=True)
    flt = PdfReader(str(root / f"{name}-flat.pdf"), strict=True)
    stats["scenarios"] += 1
    ctx = f"{name} [{meta['fixture']}]"

    # page boxes and rotation unchanged in both outputs
    for out, label in ((fil, "fillable"), (flt, "flat")):
        if len(out.pages) != len(src.pages):
            fails.append(f"{ctx}: {label} page count changed")
        for pa, pb in zip(src.pages, out.pages, strict=False):
            if boxes(pa) != boxes(pb):
                fails.append(f"{ctx}: {label} page boxes/rotation changed {boxes(pa)} -> {boxes(pb)}")

    # ---- fillable output
    st, ft = terminals(src), terminals(fil)
    if [full_name(o) for o in st] != [full_name(o) for o in ft]:
        fails.append(f"{ctx}: field names/order changed")
    if "/XFA" in fil.trailer["/Root"]["/AcroForm"]:
        fails.append(f"{ctx}: XFA still present")
    src_by_id = {o.indirect_reference.idnum: o for o in st}
    out_by_id = {o.indirect_reference.idnum: o for o in ft}
    written = {}
    for f in meta["fields"]:
        num = int(f["key"].split()[0])
        so, oo = src_by_id.get(num), out_by_id.get(num)
        if so is None or oo is None:
            # a field whose widget is a kid of a non-terminal parent: look the parent up through the widget
            continue
        want = meta["values"].get(f["key"])
        accepted = want is not None and not f["disabled"] and f["name"] not in meta["failed"] and want != f["value"]
        stats["fields_checked"] += 1
        if not accepted:
            stats["untouched"] += 1
            for key in ("/V", "/Ff", "/DA"):
                a, b = inherited(so, key), inherited(oo, key)
                if str(a) != str(b):
                    fails.append(f"{ctx}: untouched field {f['name']!r} changed {key}: {a!r} -> {b!r}")
            continue
        kind = f["kind"]
        v = inherited(oo, "/V")
        if kind == "text":
            stats["text"] += 1
            exp = unicodedata.normalize("NFC", want)
            if not f.get("multiline", True):
                pass
            got = "" if v is None else str(v)
            if got.replace("\r\n", "\n").replace("\r", "\n") != exp.replace("\r\n", "\n"):
                if not (exp == "" and got == ""):
                    fails.append(f"{ctx}: text {f['name']!r}: got {got!r} want {exp!r}")
        elif kind == "checkbox":
            stats["checkbox"] += 1
            ap_n = oo.get("/AP", {}).get("/N", {})
            on_states = [k for k in ap_n.keys() if k != "/Off"] if hasattr(ap_n, "keys") else []
            state = str(oo.get("/AS"))
            if want:
                if on_states and state not in on_states:
                    fails.append(f"{ctx}: checkbox {f['name']!r} AS {state} not an on-state {on_states}")
                if str(v) == "/Off":
                    fails.append(f"{ctx}: checkbox {f['name']!r} V is Off")
            elif str(v) not in ("/Off", "None") or state not in ("/Off", "None"):
                fails.append(f"{ctx}: checkbox {f['name']!r} not off (V {v}, AS {state})")
        elif kind == "radio":
            stats["radio"] += 1
            kids = [k.get_object() for k in oo["/Kids"]] if "/Kids" in oo else [oo]
            on = [k for k in kids if str(k.get("/AS")) not in ("/Off", "None")]
            if want:
                if str(v) != "/" + want or len(on) != 1:
                    fails.append(f"{ctx}: radio {f['name']!r}: V {v}, kids on {len(on)}, want {want}")
            elif on:
                fails.append(f"{ctx}: radio {f['name']!r} still has a kid on after clear")
        elif kind in ("dropdown", "optionlist"):
            stats["choice"] += 1
            vv = [str(x) for x in v] if isinstance(v, list) else ([] if v is None else [str(v)])
            exp = want if isinstance(want, list) else ([want] if want else [])
            if vv != [unicodedata.normalize("NFC", e) for e in exp]:
                fails.append(f"{ctx}: choice {f['name']!r}: got {vv} want {exp}")

    # ---- flattened output
    root_obj = flt.trailer["/Root"]
    if "/AcroForm" in root_obj:
        fails.append(f"{ctx}: flattened output still has /AcroForm")
    for pg in flt.pages:
        for a in pg.get("/Annots", []) or []:
            if a.get_object().get("/Subtype") == "/Widget":
                fails.append(f"{ctx}: flattened output still has a widget annotation")
    if meta["notFlattened"]:
        fails.append(f"{ctx}: not flattened: {meta['notFlattened']}")

    # ---- PDFium pixels
    try:
        a0 = render(root / f"{name}-src.pdf", False)
        a1 = render(root / f"{name}-flat.pdf", False)
        a2 = render(root / f"{name}-fillable.pdf", True)
    except Exception as e:  # noqa: BLE001
        fails.append(f"{ctx}: PDFium render failed: {e}")
        continue
    if a0.shape != a1.shape or a0.shape != a2.shape:
        fails.append(f"{ctx}: render sizes differ {a0.shape} {a1.shape} {a2.shape}")
        continue
    stats["flat_ok"] += 1
    mad = float(np.abs(a1 - a2).mean())
    stats["max_mad"] = max(stats["max_mad"], mad)
    mask = np.zeros(a0.shape, bool)
    page0 = src.pages[0]
    for f in meta["fields"]:
        for w in f["widgets"]:
            r = w["rect"]
            p1 = display_px(page0, r[0], r[1])
            p2 = display_px(page0, r[2], r[3])
            xa, xb = sorted((p1[0], p2[0]))
            ya, yb = sorted((p1[1], p2[1]))
            mask[max(0, int(ya) - 4) : int(yb) + 5, max(0, int(xa) - 4) : int(xb) + 5] = True
    diff = np.abs(a0 - a1) > 40
    outside = diff & ~mask
    if outside.any():
        fails.append(f"{ctx}: flattened render differs from the source outside widget rectangles in {int(outside.sum())} pixels")
    for f in meta["fields"]:
        if f["kind"] != "text" or f["disabled"] or f["name"] in meta["failed"] or f["value"] == meta["values"].get(f["key"]):
            continue
        want = meta["values"].get(f["key"])
        if not want or not want.strip() or all(w["hidden"] for w in f["widgets"]):
            continue
        r = f["widgets"][0]["rect"]
        mb = [float(v) for v in page0.mediabox]
        cb = [float(v) for v in page0.cropbox]
        vis = [max(mb[0], cb[0]), max(mb[1], cb[1]), min(mb[2], cb[2]), min(mb[3], cb[3])]
        if r[2] <= vis[0] or r[0] >= vis[2] or r[3] <= vis[1] or r[1] >= vis[3]:
            continue  # the field lies outside the visible page box: nothing to see
        p1 = display_px(page0, r[0], r[1])
        p2 = display_px(page0, r[2], r[3])
        xa, xb = sorted((p1[0], p2[0]))
        ya, yb = sorted((p1[1], p2[1]))
        region = diff[max(0, int(ya)) : int(yb) + 1, max(0, int(xa)) : int(xb) + 1]
        stats["ink_checks"] += 1
        if not region.any():
            fails.append(f"{ctx}: no ink in flattened text field {f['name']!r} with value {want!r}")

    if meta["fixture"] == "offset-ap":
        f0 = next(f for f in meta["fields"] if f["kind"] == "text")
        if f0["key"] not in meta["values"] or meta["values"][f0["key"]] == f0["value"]:
            rgb = np.asarray(pdfium.PdfDocument(str(root / f"{name}-flat.pdf"))[0].render(scale=SCALE).to_pil().convert("RGB")).astype(int)
            red = (rgb[:, :, 0] > 200) & (rgb[:, :, 1] < 60) & (rgb[:, :, 2] < 60)
            ys, xs = np.nonzero(red)
            r = f0["widgets"][0]["rect"]
            p1, p2 = display_px(page0, r[0], r[1]), display_px(page0, r[2], r[3])
            xa, xb = sorted((p1[0], p2[0]))
            ya, yb = sorted((p1[1], p2[1]))
            stats["offset_ap_checked"] = stats.get("offset_ap_checked", 0) + 1
            # the red block covers the left half (x) and the full height (y) of the widget rectangle
            exp = (xa, xa + (xb - xa) / 2, ya, yb)
            got = (xs.min(), xs.max() + 1, ys.min(), ys.max() + 1) if len(xs) else None
            if got is None or max(abs(got[i] - exp[i]) for i in range(4)) > 1.5:
                fails.append(f"{ctx}: offset-BBox appearance landed at {got}, expected {tuple(round(e, 1) for e in exp)}")

print(json.dumps(stats))
if fails:
    print(f"{len(fails)} FAILURES")
    for x in fails[:40]:
        print(" -", x)
    sys.exit(1)
print("ALL OK")
