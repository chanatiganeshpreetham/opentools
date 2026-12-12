"""Writes the small PDF form fixtures used by the Fill PDF form tests to src/lib/pdf/forms/fixtures/.

reportlab (BSD, dev-only, not a project dependency) is an independent producer of AcroForm fields; pypdf (BSD) is used
to make the pathological variants (hybrid XFA, signed, no appearance streams, duplicate names, rotated pages ...).
Usage (from frontend/): python scripts/gen_forms_fixtures.py
"""

from io import BytesIO
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from pypdf.generic import (
    ArrayObject,
    BooleanObject,
    DictionaryObject,
    FloatObject,
    NameObject,
    NumberObject,
    TextStringObject,
)
from reportlab.pdfgen import canvas

OUT = Path("src/lib/pdf/forms/fixtures")
OUT.mkdir(parents=True, exist_ok=True)


def basic() -> bytes:
    buf = BytesIO()
    c = canvas.Canvas(buf, pagesize=(400, 600), invariant=1)
    c.setFont("Helvetica", 11)
    c.drawString(30, 570, "Basic form fixture")
    f = c.acroForm
    f.textfield(name="full_name", tooltip="Full name", x=30, y=520, width=200, height=22, value="", fieldFlags="")
    f.textfield(name="notes", tooltip="Notes", x=30, y=430, width=200, height=70, fieldFlags="multiline")
    f.textfield(name="short5", tooltip="Max five", x=30, y=395, width=80, height=20, maxlen=5)
    f.textfield(name="comb8", tooltip="Comb eight", x=30, y=360, width=160, height=22, maxlen=8, fieldFlags="comb")
    f.textfield(name="secret", tooltip="Password", x=30, y=325, width=120, height=20, fieldFlags="password")
    f.textfield(name="locked", tooltip="Read only", x=30, y=290, width=120, height=20, value="fixed", fieldFlags="readOnly")
    f.textfield(name="must", tooltip="Required", x=30, y=255, width=120, height=20, fieldFlags="required")
    f.checkbox(name="agree", tooltip="Agree", x=30, y=220, size=16, checked=False, buttonStyle="check", fieldFlags="")
    f.radio(name="colour", value="red", tooltip="Red", x=30, y=190, size=14, selected=False, fieldFlags="noToggleToOff radio")
    f.radio(name="colour", value="green", tooltip="Green", x=60, y=190, size=14, selected=False, fieldFlags="noToggleToOff radio")
    f.radio(name="colour", value="blue", tooltip="Blue", x=90, y=190, size=14, selected=False, fieldFlags="noToggleToOff radio")
    f.choice(name="country", tooltip="Country", x=30, y=150, width=140, height=22, options=["France", "Germany", "Spain"], value="France", fieldFlags="combo")
    f.choice(name="fruit", tooltip="Fruit", x=200, y=150, width=140, height=22, options=[("a", "Apple"), ("b", "Banana")], value="a", fieldFlags="combo edit")
    f.listbox(name="pets", tooltip="Pets", x=30, y=60, width=140, height=70, options=["Cat", "Dog", "Fish"], value="Cat", fieldFlags="multiSelect")
    c.save()
    return buf.getvalue()


def flat() -> bytes:
    buf = BytesIO()
    c = canvas.Canvas(buf, pagesize=(300, 200), invariant=1)
    c.drawString(20, 150, "Name: ______________________")
    c.save()
    return buf.getvalue()


def rewrite(data: bytes, fn) -> bytes:
    r = PdfReader(BytesIO(data))
    w = PdfWriter(clone_from=r)
    fn(w)
    out = BytesIO()
    w.write(out)
    return out.getvalue()


def rotated_offset(w: PdfWriter) -> None:
    p = w.pages[0]
    p[NameObject("/MediaBox")] = ArrayObject([FloatObject(-50), FloatObject(-40), FloatObject(350), FloatObject(560)])
    p[NameObject("/CropBox")] = ArrayObject([FloatObject(-20), FloatObject(0), FloatObject(330), FloatObject(500)])
    p[NameObject("/Rotate")] = NumberObject(90)


def hybrid_xfa(w: PdfWriter) -> None:
    af = w._root_object["/AcroForm"]
    xfa = w._add_object(w._add_object(DictionaryObject()))  # placeholder object, replaced below
    from pypdf.generic import StreamObject

    s = StreamObject()
    s.set_data(b"<xdp:xdp xmlns:xdp='http://ns.adobe.com/xdp/'></xdp:xdp>")
    af[NameObject("/XFA")] = ArrayObject([TextStringObject("template"), w._add_object(s)])
    del xfa


def pure_xfa(w: PdfWriter) -> None:
    from pypdf.generic import StreamObject

    s = StreamObject()
    s.set_data(b"<xdp:xdp xmlns:xdp='http://ns.adobe.com/xdp/'></xdp:xdp>")
    w._root_object[NameObject("/AcroForm")] = DictionaryObject(
        {NameObject("/XFA"): ArrayObject([TextStringObject("template"), w._add_object(s)]), NameObject("/Fields"): ArrayObject()}
    )
    w.pages[0][NameObject("/Annots")] = ArrayObject()


def no_ap(w: PdfWriter) -> None:
    for a in w.pages[0].get("/Annots", []):
        o = a.get_object()
        if "/AP" in o:
            del o["/AP"]
    w._root_object["/AcroForm"][NameObject("/NeedAppearances")] = BooleanObject(True)


def signed(w: PdfWriter) -> None:
    sig = DictionaryObject(
        {
            NameObject("/FT"): NameObject("/Sig"),
            NameObject("/T"): TextStringObject("sig1"),
            NameObject("/Subtype"): NameObject("/Widget"),
            NameObject("/Rect"): ArrayObject([FloatObject(200), FloatObject(20), FloatObject(380), FloatObject(60)]),
            NameObject("/V"): DictionaryObject(
                {NameObject("/Type"): NameObject("/Sig"), NameObject("/Filter"): NameObject("/Adobe.PPKLite"), NameObject("/Contents"): TextStringObject("00")}
            ),
            NameObject("/P"): w.pages[0].indirect_reference,
        }
    )
    ref = w._add_object(sig)
    w.pages[0]["/Annots"].append(ref)
    w._root_object["/AcroForm"]["/Fields"].append(ref)


def empty_sig(w: PdfWriter) -> None:
    sig = DictionaryObject(
        {
            NameObject("/FT"): NameObject("/Sig"),
            NameObject("/T"): TextStringObject("Signature1"),
            NameObject("/Subtype"): NameObject("/Widget"),
            NameObject("/F"): NumberObject(4),
            NameObject("/Rect"): ArrayObject([FloatObject(200), FloatObject(20), FloatObject(380), FloatObject(60)]),
            NameObject("/P"): w.pages[0].indirect_reference,
        }
    )
    ref = w._add_object(sig)
    w.pages[0]["/Annots"].append(ref)
    w._root_object["/AcroForm"]["/Fields"].append(ref)


def dup_names(w: PdfWriter) -> None:
    annots = [a.get_object() for a in w.pages[0]["/Annots"]]
    texts = [a for a in annots if a.get("/FT") == "/Tx"]
    texts[1][NameObject("/T")] = texts[0]["/T"]


def hostile_names(w: PdfWriter) -> None:
    annots = [a.get_object() for a in w.pages[0]["/Annots"]]
    texts = [a for a in annots if a.get("/FT") == "/Tx"]
    texts[0][NameObject("/T")] = TextStringObject("<img src=x onerror=alert(1)>")
    texts[0][NameObject("/TU")] = TextStringObject("‮evil‬ <script>alert(2)</script>")
    texts[1][NameObject("/T")] = TextStringObject("A" * 5000)
    texts[2][NameObject("/T")] = TextStringObject("a.b.\"quote\"'x")
    texts[2][NameObject("/V")] = TextStringObject("<b>bold</b>")


def with_js(w: PdfWriter) -> None:
    js = DictionaryObject({NameObject("/S"): NameObject("/JavaScript"), NameObject("/JS"): TextStringObject("app.alert('hello'); this.submitForm('http://example.invalid/')")})
    w._root_object[NameObject("/OpenAction")] = w._add_object(js)
    annots = [a.get_object() for a in w.pages[0]["/Annots"]]
    texts = [a for a in annots if a.get("/FT") == "/Tx"]
    texts[0][NameObject("/AA")] = DictionaryObject({NameObject("/C"): w._add_object(js), NameObject("/F"): w._add_object(js)})


def offset_ap(w: PdfWriter) -> None:
    """First text widget gets an AP whose BBox is offset and has a /Matrix, to test flatten placement."""
    from pypdf.generic import StreamObject

    annots = [a.get_object() for a in w.pages[0]["/Annots"]]
    t = [a for a in annots if a.get("/FT") == "/Tx"][0]
    rect = [float(x) for x in t["/Rect"]]
    wd, ht = rect[2] - rect[0], rect[3] - rect[1]
    s = StreamObject()
    # a filled red block over the left half of the BBox (BBox coordinates), drawn in a 100x40 box scaled by Matrix
    s.set_data(b"1 0 0 rg 100 100 50 40 re f")
    s.update(
        {
            NameObject("/Type"): NameObject("/XObject"),
            NameObject("/Subtype"): NameObject("/Form"),
            NameObject("/BBox"): ArrayObject([FloatObject(100), FloatObject(100), FloatObject(200), FloatObject(140)]),
            NameObject("/Matrix"): ArrayObject([FloatObject(1), FloatObject(0), FloatObject(0), FloatObject(1), FloatObject(0), FloatObject(0)]),
        }
    )
    t[NameObject("/AP")] = DictionaryObject({NameObject("/N"): w._add_object(s)})
    _ = (wd, ht)


FIXTURES = {
    "basic": lambda: basic(),
    "flat": lambda: flat(),
    "rotated-offset": lambda: rewrite(basic(), rotated_offset),
    "xfa-hybrid": lambda: rewrite(basic(), hybrid_xfa),
    "xfa-pure": lambda: rewrite(flat(), pure_xfa),
    "no-ap": lambda: rewrite(basic(), no_ap),
    "signed": lambda: rewrite(basic(), signed),
    "empty-sig": lambda: rewrite(basic(), empty_sig),
    "dup-names": lambda: rewrite(basic(), dup_names),
    "hostile-names": lambda: rewrite(basic(), hostile_names),
    "js": lambda: rewrite(basic(), with_js),
    "offset-ap": lambda: rewrite(basic(), offset_ap),
}
for name, fn in FIXTURES.items():
    data = fn()
    (OUT / f"{name}.pdf").write_bytes(data)
    print(f"{name}.pdf {len(data)} bytes")
