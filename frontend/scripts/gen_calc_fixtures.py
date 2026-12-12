"""Oracle for percentage and date calculators: Python fractions, datetime and dateutil.relativedelta.

Usage (from frontend/): python scripts/gen_calc_fixtures.py  -> src/lib/dev/calc.fixtures.json (committed)
"""

import json
import random
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal, getcontext
from fractions import Fraction as F
from pathlib import Path

from dateutil.relativedelta import relativedelta

getcontext().prec = 60
rnd = random.Random(2025)


def fmt(x: F, digits: int) -> str:
    q = (Decimal(x.numerator) / Decimal(x.denominator)).quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP)
    s = format(q, "f")
    s = s.rstrip("0").rstrip(".") if "." in s else s
    return "0" if s in ("-0", "") else s


nums = ["0", "1", "5", "12.5", "100", "250", "-40", "0.07", "33.333", "1e3", "99999.99", "-0.5", "7"]
pct = []
for _ in range(400):
    op = rnd.choice(["of", "what", "change", "increase", "decrease"])
    a, b = rnd.choice(nums), rnd.choice(nums)
    A, B = F(Decimal(a)), F(Decimal(b))
    try:
        r = {
            "of": lambda: A / 100 * B,
            "what": lambda: A / B * 100,
            "change": lambda: (B - A) / A * 100,
            "increase": lambda: B * (1 + A / 100),
            "decrease": lambda: B * (1 - A / 100),
        }[op]()
    except ZeroDivisionError:
        r = None
    pct.append({"op": op, "a": a, "b": b, "out": None if r is None else fmt(r, 6)})

dates = []
base = date(1900, 1, 1)
special = [date(2024, 2, 29), date(2023, 1, 31), date(2000, 2, 29), date(1900, 2, 28), date(2100, 3, 1), date(2024, 12, 31), date(1999, 12, 31), date(1, 1, 1)]
for _ in range(600):
    a = rnd.choice(special) if rnd.random() < 0.4 else base + timedelta(days=rnd.randint(0, 80000))
    b = a + timedelta(days=rnd.choice([0, 1, 27, 28, 29, 30, 31, 59, 365, 366, 1000, rnd.randint(0, 40000)]))
    rd = relativedelta(b, a)
    weekend = rnd.choice([[5, 6], [4, 5], [6]])  # python weekday(): Mon=0
    py_wk = {0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6}
    biz = sum(1 for i in range((b - a).days) if (a + timedelta(days=i)).weekday() not in weekend)
    js_weekend = [(w + 1) % 7 for w in weekend]  # JS/Sunday=0 numbering
    dd = {"years": rnd.randint(0, 5), "months": rnd.randint(0, 30), "days": rnd.randint(0, 400)}
    added = a + relativedelta(years=dd["years"], months=dd["months"], days=dd["days"])
    dates.append({
        "a": a.isoformat(), "b": b.isoformat(), "years": rd.years, "months": rd.months, "days": rd.days,
        "total": (b - a).days, "weekdayA": (a.weekday() + 1) % 7, "weekend": js_weekend, "business": biz,
        "add": dd, "added": added.isoformat() if added.year <= 9999 else None,
    })
Path(__file__).resolve().parent.parent.joinpath("src/lib/dev/calc.fixtures.json").write_text(json.dumps({"pct": pct, "dates": dates}) + "\n")
print(len(pct), "percentage cases;", len(dates), "date cases")
