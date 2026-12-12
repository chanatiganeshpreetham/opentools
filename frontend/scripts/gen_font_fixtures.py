"""Writes src/lib/pdf/fonts/noto-cmap.fixture.json: for every shipped Noto Sans subset file, the code points of its cmap and
OS/2 fsType, read with fontTools (an independent font parser). Dev-only; fontTools is not a project dependency.
Usage (from frontend/): python scripts/gen_font_fixtures.py
"""

import json
from pathlib import Path

from fontTools.ttLib import TTFont

SUBSETS = ["latin", "latin-ext", "vietnamese", "cyrillic", "cyrillic-ext", "greek", "greek-ext"]
base = Path("node_modules/@fontsource/noto-sans/files")
out = {}
for s in SUBSETS:
    for w, st in [(400, "normal"), (700, "normal"), (400, "italic"), (700, "italic")]:
        f = TTFont(base / f"noto-sans-{s}-{w}-{st}.woff")
        cps = sorted(c for c in f.getBestCmap() if c > 0)
        out[f"{s}-{w}-{st}"] = {"fsType": f["OS/2"].fsType, "cps": cps}
dest = Path("src/lib/pdf/fonts/noto-cmap.fixture.json")
dest.write_text(json.dumps(out, separators=(",", ":")), encoding="utf8")
print("wrote", dest, dest.stat().st_size, "bytes")
