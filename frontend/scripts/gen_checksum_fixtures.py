"""SHA-1/256/384/512 reference digests from Python hashlib for messages around the padding block boundaries.
Usage (from frontend/): python scripts/gen_checksum_fixtures.py -> src/lib/dev/checksum.fixtures.json (committed)
"""
import hashlib
import json
import random
from pathlib import Path

rnd = random.Random(6234)
sizes = [0, 1, 3, 55, 56, 57, 63, 64, 65, 111, 112, 113, 119, 120, 127, 128, 129, 200, 255, 256, 1000]
cases = []
for n in sizes:
    data = bytes(rnd.randrange(256) for _ in range(n))
    cases.append({"hex": data.hex(), **{a: hashlib.new(a.replace("-", "").lower(), data).hexdigest() for a in ("SHA-1", "SHA-256", "SHA-384", "SHA-512")}})
big = b"a" * 1_000_000  # NIST long message: one million 'a'
cases.append({"million_a": True, **{a: hashlib.new(a.replace("-", "").lower(), big).hexdigest() for a in ("SHA-1", "SHA-256", "SHA-384", "SHA-512")}})
Path(__file__).resolve().parent.parent.joinpath("src/lib/dev/checksum.fixtures.json").write_text(json.dumps(cases) + "\n")
print(len(cases), "cases")
