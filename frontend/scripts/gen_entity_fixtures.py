"""Fixtures for HTML entities and the Unicode inspector, from Python 3.12 (html, unicodedata). Dev-only; nothing here is shipped
except src/lib/dev/entities.table.json (the WHATWG named-character-reference table as published in html.entities.html5).

Usage (from frontend/): python scripts/gen_entity_fixtures.py
  -> src/lib/dev/entities.table.json, src/lib/dev/unicode.fixtures.json
"""
import html
import html.entities
import json
import random
import unicodedata
from pathlib import Path

here = Path(__file__).resolve().parent.parent / "src" / "lib" / "dev"
table = {k: v for k, v in html.entities.html5.items()}
(here / "entities.table.json").write_text(json.dumps(table, separators=(",", ":"), sort_keys=True) + "\n", encoding="utf8")

(here / "charrefs.json").write_text(json.dumps({
    "invalidCharrefs": {str(k): v for k, v in html._invalid_charrefs.items()},
    "invalidCodepoints": sorted(html._invalid_codepoints),
}, sort_keys=True) + "\n", encoding="utf8")

rnd = random.Random(2231)
names = list(table)
parts = ["&", "&;", "&#", "&#x", "&#38;", "&#x26", "&#0;", "&#x80;", "&#x9F;", "&#xD800;", "&#x110000;", "&#99999999999;", "&#65", "&#X41;",
         "&amp", "&ampx", "&notit;", "&not;", "&notin;", "&lt;b&gt;", "&copy", "&copy;", "&CounterClockwiseContourIntegral;", " ", "text", "é", "😀", "&nosuch;", "&#12", "&#1114111;", "&#xFFFE;", "&#x1;", "&#128;"]
cases = []
for _ in range(1500):
    s = "".join(rnd.choice(parts) if rnd.random() < 0.6 else "&" + rnd.choice(names) for _ in range(rnd.randint(0, 6)))
    cases.append({"in": s, "out": html.unescape(s)})
for n in rnd.sample(names, 400):
    cases.append({"in": "&" + n, "out": html.unescape("&" + n)})

def assigned(cp):
    return unicodedata.category(chr(cp)) != "Cn"

props = []
cps = [0x41, 0xE9, 0x301, 0x200D, 0x20AC, 0x1F600, 0x1F468, 0x4F60, 0xFF21, 0x2028, 0x7F, 0xA0, 0x10FFFF, 0xFFFD, 0x0, 0x1F1E6]
while len(props) < 300:
    cp = rnd.choice(cps) if rnd.random() < 0.1 else rnd.randint(0, 0x2FFFF)
    if 0xD800 <= cp <= 0xDFFF or not assigned(cp):
        continue
    ch = chr(cp)
    props.append({"cp": cp, "cat": unicodedata.category(ch), "utf8": ch.encode().hex(), "utf16": ch.encode("utf-16-be").hex()})

norm = []
pool = ["a", "é", "é", "ﬁ", "Å", "Å", "Å", "①", "가", "가", "ǆ", "क़", "ẋ̣", "ẋ̣", "㌀", "ｱ", "²", "½", "Ω", "Ω", "😀"]
for _ in range(400):
    s = "".join(rnd.choice(pool) for _ in range(rnd.randint(1, 6)))
    norm.append({"s": s, **{f: unicodedata.normalize(f, s) for f in ("NFC", "NFD", "NFKC", "NFKD")}})
(here / "unicode.fixtures.json").write_text(json.dumps({"entities": cases, "props": props, "norm": norm}) + "\n", encoding="utf8")
print(len(table), "entities;", len(cases), "decode cases;", len(props), "props;", len(norm), "norm")
