"""Independent oracle for rotate/flip and ICO building, using Pillow 13.0.0 (dev only; not a project dependency).

Usage (from frontend/): python scripts/gen_image_fixtures.py  -> src/lib/image/orient.fixtures.json (committed)
- Orientation: random RGBA images, each operation done with Pillow's transpose(); expected pixels are stored as hex.
  Pillow's ROTATE_90 is counter-clockwise, so clockwise 90 is ROTATE_270.
- ICO: Pillow writes an ICO from images of several sizes; we store the PNG payloads it embedded and the complete file.
  Our builder, fed those same payloads, must reproduce Pillow's file byte for byte.
"""
import io
import json
import random
import struct
from pathlib import Path

from PIL import Image

rnd = random.Random(99)
OPS = {
    "rotate90": Image.Transpose.ROTATE_270,  # clockwise
    "rotate180": Image.Transpose.ROTATE_180,
    "rotate270": Image.Transpose.ROTATE_90,  # clockwise 270 = counter-clockwise 90
    "flipH": Image.Transpose.FLIP_LEFT_RIGHT,
    "flipV": Image.Transpose.FLIP_TOP_BOTTOM,
}
cases = []
for _ in range(60):
    w, h = rnd.randint(1, 9), rnd.randint(1, 9)
    img = Image.new("RGBA", (w, h))
    img.putdata([tuple(rnd.randint(0, 255) for _ in range(4)) for _ in range(w * h)])
    for name, op in OPS.items():
        out = img.transpose(op)
        cases.append({"op": name, "w": w, "h": h, "in": img.tobytes().hex(), "ow": out.width, "oh": out.height, "out": out.tobytes().hex()})

ico = []
for sizes in ([16], [16, 32], [16, 32, 48], [32, 48, 64, 128, 256], [48, 16]):
    base = Image.new("RGBA", (256, 256))
    base.putdata([(rnd.randint(0, 255), rnd.randint(0, 255), rnd.randint(0, 255), rnd.choice([0, 255, 128])) for _ in range(256 * 256)])
    buf = io.BytesIO()
    base.save(buf, format="ICO", sizes=[(s, s) for s in sizes])
    data = buf.getvalue()
    count = struct.unpack_from("<H", data, 4)[0]
    entries = []
    for i in range(count):
        w, h, _c, _r, planes, bpp, size, off = struct.unpack_from("<BBBBHHII", data, 6 + 16 * i)
        entries.append({"size": w or 256, "png": data[off : off + size].hex(), "planes": planes, "bpp": bpp})
    ico.append({"entries": entries, "file": data.hex()})
Path(__file__).resolve().parent.parent.joinpath("src/lib/image/orient.fixtures.json").write_text(json.dumps({"orient": cases, "ico": ico}) + "\n")
print(len(cases), "orientation cases;", len(ico), "ico files")
