"""EXIF fixtures written by Pillow 13.0.0 (dev only): JPEGs with known tags in both byte orders.
Usage (from frontend/): python scripts/gen_exif_fixtures.py -> src/lib/image/exif.fixtures.json (committed)
Expected values are the inputs we gave Pillow, converted to the reader's output format (rationals as "n/d").
"""
import io
import json
import random
from fractions import Fraction
from pathlib import Path

from PIL import Image
from PIL.TiffImagePlugin import IFDRational

rnd = random.Random(42)
MAKES = ["Canon", "NIKON CORPORATION", "SONY", "Fujifilm", "Ünïcode Cam"]
cases = []


def rat(n, d):
    return IFDRational(n, d)


for i in range(40):
    little = i % 2 == 0
    exif = Image.Exif()
    exif.endian = "<" if little else ">"
    want = []  # (ifd, tag, value)
    make, model = rnd.choice(MAKES), f"Model {rnd.randint(1, 999)}"
    orient = rnd.randint(1, 8)
    ifd0 = {271: make, 272: model, 274: orient, 305: f"Soft {rnd.randint(1, 9)}.{rnd.randint(0, 9)}", 306: "2024:05:06 07:08:09", 282: rat(72, 1)}
    for k, v in ifd0.items():
        exif[k] = v
        want.append(("IFD0", k, v))
    ex = exif.get_ifd(0x8769)
    ex_vals = {33434: rat(1, rnd.choice([30, 60, 125, 250, 4000])), 33437: rat(rnd.randint(14, 80), 10), 34855: rnd.choice([100, 200, 400, 3200, 51200]), 36867: "2023:12:31 23:59:58", 37386: rat(rnd.choice([24, 35, 50, 85, 200]), 1)}
    for k, v in ex_vals.items():
        ex[k] = v
        want.append(("Exif", k, v))
    if i % 4 != 3:
        gps = exif.get_ifd(0x8825)
        lat = (rat(rnd.randint(0, 89), 1), rat(rnd.randint(0, 59), 1), rat(rnd.randint(0, 5999), 100))
        lon = (rat(rnd.randint(0, 179), 1), rat(rnd.randint(0, 59), 1), rat(rnd.randint(0, 5999), 100))
        g = {1: rnd.choice(["N", "S"]), 2: lat, 3: rnd.choice(["E", "W"]), 4: lon, 5: 0, 6: rat(rnd.randint(0, 3000), 10)}
        for k, v in g.items():
            gps[k] = v
            want.append(("GPS", k, v))
    img = Image.new("RGB", (4, 3), (10, 20, 30))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", exif=exif)
    def conv(v):
        if isinstance(v, IFDRational):
            f = Fraction(int(v.numerator), int(v.denominator))
            return f"{f.numerator}/{f.denominator}"
        if isinstance(v, tuple):
            return [conv(x) for x in v]
        if isinstance(v, str):
            return v.encode("ascii", "replace").decode()  # Pillow writes EXIF ASCII with replacement
        return v
    cases.append({"jpeg": buf.getvalue().hex(), "little": little, "want": [{"ifd": a, "tag": b, "value": conv(c)} for a, b, c in want]})
Path(__file__).resolve().parent.parent.joinpath("src/lib/image/exif.fixtures.json").write_text(json.dumps(cases) + "\n", encoding="utf8")
print(len(cases), "files")
