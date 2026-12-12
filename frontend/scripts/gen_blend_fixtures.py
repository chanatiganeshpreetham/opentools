"""Oracle for the image watermark blend: fractions.Fraction with explicit half-up rounding (straight-alpha source-over).
Usage (from frontend/): python scripts/gen_blend_fixtures.py -> src/lib/image/blend.fixtures.json (committed)
"""
import json
import random
from fractions import Fraction as F
from math import floor
from pathlib import Path

rnd = random.Random(255)


def rnd_half_up(x: F) -> int:
    return floor(x + F(1, 2))


def blend_px(src, ov, op):
    a = F(ov[3], 255) * F(op, 100)
    sb = F(src[3], 255)
    out_a = a + sb * (1 - a)
    if out_a == 0:
        return [0, 0, 0, 0]
    rgb = [rnd_half_up((F(ov[k]) * a + F(src[k]) * sb * (1 - a)) / out_a) for k in range(3)]
    return rgb + [rnd_half_up(out_a * 255)]


cases = []
for _ in range(80):
    W, H = rnd.randint(1, 8), rnd.randint(1, 8)
    w, h = rnd.randint(1, 6), rnd.randint(1, 6)
    x, y = rnd.randint(-3, W + 1), rnd.randint(-3, H + 1)
    op = rnd.choice([1, 5, 25, 33, 50, 77, 99, 100])
    base = [[rnd.randint(0, 255) for _ in range(3)] + [rnd.choice([255, 255, 255, 0, 128, rnd.randint(0, 255)])] for _ in range(W * H)]
    ov = [[rnd.randint(0, 255) for _ in range(3)] + [rnd.choice([255, 0, 128, rnd.randint(0, 255)])] for _ in range(w * h)]
    out = [list(p) for p in base]
    for oy in range(h):
        for ox in range(w):
            bx, by = x + ox, y + oy
            if 0 <= bx < W and 0 <= by < H:
                o = ov[oy * w + ox]
                if o[3] == 0:
                    continue
                out[by * W + bx] = blend_px(base[by * W + bx], o, op)
    flat = lambda l: [v for p in l for v in p]
    cases.append({"W": W, "H": H, "w": w, "h": h, "x": x, "y": y, "op": op, "base": flat(base), "ov": flat(ov), "out": flat(out)})
Path(__file__).resolve().parent.parent.joinpath("src/lib/image/blend.fixtures.json").write_text(json.dumps(cases) + "\n")
print(len(cases), "cases")
