"""Generate expected values for the HMAC and number-base tests with Python's standard library (independent oracle).

Usage (from frontend/): python scripts/gen_dev_fixtures.py
Writes src/lib/dev/hmac.fixtures.json and src/lib/dev/base.fixtures.json. The files are committed.
"""

import base64
import hashlib
import hmac
import json
import random
from pathlib import Path

out = Path(__file__).resolve().parent.parent / "src" / "lib" / "dev"
ALGS = {"SHA-256": "sha256", "SHA-384": "sha384", "SHA-512": "sha512", "SHA-1": "sha1"}

keys_data = [
    ("hex", "0b" * 20, b"Hi There"),  # RFC 4231 case 1
    ("text", "Jefe", b"what do ya want for nothing?"),  # RFC 4231 case 2
    ("hex", "aa" * 131, b"Test Using Larger Than Block-Size Key - Hash Key First"),  # case 6 style
    ("text", "", b"empty key"),
    ("text", "key", b""),
    ("text", "ключ-🔑", "данные ✓ ünï".encode()),
    ("hex", "00", b"single zero byte key equals the empty key"),
    ("base64", base64.b64encode(bytes(range(200))).decode(), bytes(range(256)).hex().encode()),
]
cases = []
for fmt, key, data in keys_data:
    kb = key.encode() if fmt == "text" else bytes.fromhex(key) if fmt == "hex" else base64.b64decode(key)
    for alg, hname in ALGS.items():
        mac = hmac.new(kb, data, getattr(hashlib, hname)).digest()
        cases.append(
            {"alg": alg, "keyFormat": fmt, "key": key, "data": data.decode(), "hex": mac.hex(), "base64": base64.b64encode(mac).decode()}
        )
(out / "hmac.fixtures.json").write_text(json.dumps(cases, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")

DIG = "0123456789abcdefghijklmnopqrstuvwxyz"


def to_base(n, b):
    if n == 0:
        return "0"
    s, neg = "", n < 0
    n = abs(n)
    while n:
        s = DIG[n % b] + s
        n //= b
    return "-" + s if neg else s


rnd = random.Random(1234)
numbers = [0, 1, -1, 255, 256, -128, 127, -129, 2**63 - 1, -(2**63), 2**64 - 1, 2**64, 10**40, -(10**40)]
numbers += [rnd.randint(-(2**70), 2**70) for _ in range(60)]
rows = []
for n in numbers:
    for b in (2, 3, 8, 10, 16, 36, rnd.randint(2, 36)):
        views = {}
        for bits in (8, 16, 32, 64):
            fits_u = 0 <= n < 2**bits
            fits_s = -(2 ** (bits - 1)) <= n < 2 ** (bits - 1)
            pat = n % (2**bits)
            views[str(bits)] = {
                "unsigned": fits_u,
                "signed": fits_s,
                "binary": format(pat, f"0{bits}b") if fits_u or fits_s else None,
                "hex": format(pat, f"0{bits // 4}X") if fits_u or fits_s else None,
            }
        text = to_base(n, b)
        assert int(text, b) == n
        rows.append({"n": str(n), "base": b, "text": text, "views": views})
(out / "base.fixtures.json").write_text(json.dumps(rows, ensure_ascii=False) + "\n", encoding="utf-8")
print(len(cases), "hmac cases;", len(rows), "base cases")
