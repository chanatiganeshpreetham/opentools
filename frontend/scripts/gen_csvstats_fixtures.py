"""Oracle for CSV statistics: Python csv + fractions + decimal (all exact). Usage (from frontend/):
python scripts/gen_csvstats_fixtures.py -> src/lib/dev/csvstats.fixtures.json (committed)
Quantiles use the inclusive linear method; standard deviations are square roots rounded half up at 9 decimals.
"""
import csv
import io
import json
import random
import re
from decimal import ROUND_HALF_UP, Decimal, getcontext
from fractions import Fraction as F
from pathlib import Path

getcontext().prec = 80
NUMBER = re.compile(r"^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$")
rnd = random.Random(12)


def fmt(x: F, digits: int = 9) -> str:
    d = Decimal(x.numerator) / Decimal(x.denominator)
    s = format(d.quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP), "f")
    s = s.rstrip("0").rstrip(".") if "." in s else s
    return "0" if s in ("-0", "") else s


def sqrt_fmt(x: F, digits: int = 9) -> str:
    d = (Decimal(x.numerator) / Decimal(x.denominator)).sqrt()
    return fmt(F(d), digits)


def quant(s, p):
    pos = p * (len(s) - 1)
    lo = int(pos)
    fr = pos - lo
    hi = min(lo + 1, len(s) - 1)
    return s[lo] + fr * (s[hi] - s[lo])


def stats(name, cells):
    filled = [c for c in cells if c.strip() != ""]
    out = {"name": name, "rows": len(cells), "empty": len(cells) - len(filled)}
    if not filled:
        return {**out, "kind": "empty", "distinct": 0}
    out["distinct"] = len(set(filled))
    if not all(NUMBER.match(c.strip()) for c in filled):
        cnt = {}
        for c in filled:
            cnt[c] = cnt.get(c, 0) + 1
        top = sorted(cnt.items(), key=lambda kv: (-kv[1], kv[0]))[:5]
        lens = [len(c) for c in filled]
        return {**out, "kind": "text", "text": {"shortest": min(lens), "longest": max(lens), "mostCommon": [{"value": v, "count": n} for v, n in top]}}
    nums = sorted(F(Decimal(c.strip())) for c in filled)
    n = len(nums)
    sm = sum(nums, F(0))
    mean = sm / n
    sq = sum(((x - mean) ** 2 for x in nums), F(0))
    return {**out, "kind": "number", "numeric": {
        "count": n, "sum": fmt(sm), "mean": fmt(mean), "median": fmt(quant(nums, F(1, 2))),
        "q1": fmt(quant(nums, F(1, 4))), "q3": fmt(quant(nums, F(3, 4))), "min": fmt(nums[0]), "max": fmt(nums[-1]),
        "stdevPop": sqrt_fmt(sq / n), "stdevSample": sqrt_fmt(sq / (n - 1)) if n > 1 else None}}


def cell(kind):
    if kind == "int":
        return str(rnd.randint(-50, 500))
    if kind == "dec":
        return rnd.choice(["%.2f", "%.3f", "%.1f"]) % rnd.uniform(-100, 1000)
    if kind == "sci":
        return rnd.choice(["1e3", "2.5E-2", "-4e1", "+7", ".5", "3."])
    return rnd.choice(["red", "green", "blue", "x y", "é", "", "N/A", "12abc"])


cases = []
for _ in range(120):
    ncols = rnd.randint(1, 4)
    kinds = [rnd.choice(["int", "dec", "sci", "text", "int", "dec"]) for _ in range(ncols)]
    nrows = rnd.randint(0, 25)
    rows = [[cell(k) if rnd.random() > 0.1 else "" for k in kinds] for _ in range(nrows)]
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow([f"c{i}" for i in range(ncols)])
    w.writerows(rows)
    text = buf.getvalue()
    parsed = [r for r in csv.reader(io.StringIO(text)) if r]
    body = parsed[1:]
    cols = [stats(f"c{i}", [r[i] if i < len(r) else "" for r in body]) for i in range(ncols)]
    cases.append({"csv": text, "rows": len(body), "columns": cols})
Path(__file__).resolve().parent.parent.joinpath("src/lib/dev/csvstats.fixtures.json").write_text(json.dumps(cases) + "\n")
print(len(cases), "cases")
