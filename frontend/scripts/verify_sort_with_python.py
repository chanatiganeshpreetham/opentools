"""Re-implement the documented sort rules in Python and compare with OpenTools' sortRows on random cases.

Usage (from frontend/):
    OT_SORT_DUMP=C:/tmp/sort.json npx vitest run src/lib/data/tableOps.test.ts
    python scripts/verify_sort_with_python.py C:/tmp/sort.json

Rules: blank cells last; values that do not parse as the chosen type after the parseable ones (ordered as text);
direction applies only within the parseable group; ties fall through to the next key and finally input order
(stable). Text columns in the random data are single ASCII lowercase letters, where Python's code point order and
Intl.Collator agree, so this checks the algorithm, not locale collation.
"""

import functools
import json
import re
import sys
from datetime import datetime

NUM = re.compile(r"^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$")
DATE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$")


def rank(v, kind):
    if v.strip() == "":
        return (2, 0)
    if kind == "number":
        return (0, float(v.strip())) if NUM.match(v.strip()) else (1, v)
    if kind == "date":
        m = DATE.match(v.strip())
        if not m:
            return (1, v)
        y, mo, d, h, mi, s = (int(x) if x else 0 for x in m.groups())
        try:
            return (0, datetime(y, mo, d, h, mi, s).timestamp())
        except ValueError:
            return (1, v)
    return (0, v)


def sort_rows(rows, keys):
    def cmp(p, q):
        for k in keys:
            ca, va = rank(p[1][k["col"]], k["type"])
            cb, vb = rank(q[1][k["col"]], k["type"])
            if ca != cb:
                return ca - cb
            c = (va > vb) - (va < vb)
            if c:
                return -c if k["desc"] else c
        return p[0] - q[0]

    return [r for _, r in sorted(enumerate(rows), key=functools.cmp_to_key(cmp))]


cases = json.load(open(sys.argv[1], encoding="utf-8"))
bad = sum(1 for c in cases if sort_rows(c["rows"], c["keys"]) != c["out"])
print(f"{len(cases)} random sorts, {bad} mismatches")
sys.exit(1 if bad else 0)
