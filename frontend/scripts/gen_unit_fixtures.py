"""Independent oracle for the unit converter: derives every unit from its DEFINING relations with fractions.Fraction.

Usage (from frontend/): python scripts/gen_unit_fixtures.py   -> src/lib/dev/units.fixtures.json (committed).
Units are defined the way standards define them (inch = 0.0254 m, foot = 12 in, acre = 43560 ft^2, gallon = 231 in^3,
lbf = lb * g_n, psi = lbf / in^2 ...), not by the decimal constants used in the TypeScript, so a typo there shows up.
"""

import itertools
import json
import random
from decimal import ROUND_HALF_UP, Decimal, getcontext
from fractions import Fraction as F
from pathlib import Path

getcontext().prec = 80
inch = F(254, 10000)
ft = 12 * inch
lb = F(45359237, 100000000)
gal = 231 * inch**3 * 1000  # litres
lbf = lb * F(980665, 100000)
cat = {
    "length": {"mm": F(1, 1000), "cm": F(1, 100), "m": F(1), "km": F(1000), "in": inch, "ft": ft, "yd": 3 * ft, "mi": 5280 * ft, "nmi": F(1852)},
    "mass": {"mg": F(1, 10**6), "g": F(1, 1000), "kg": F(1), "t": F(1000), "oz": lb / 16, "lb": lb, "st": 14 * lb},
    "area": {"mm2": F(1, 10**6), "cm2": F(1, 10**4), "m2": F(1), "ha": F(10**4), "km2": F(10**6), "in2": inch**2, "ft2": ft**2, "ac": 43560 * ft**2, "mi2": (5280 * ft) ** 2},
    "volume": {"ml": F(1, 1000), "l": F(1), "m3": F(1000), "tsp": gal / 768, "tbsp": gal / 256, "floz": gal / 128, "cup": gal / 16, "pt": gal / 8, "qt": gal / 4, "gal": gal},
    "speed": {"ms": F(1), "kmh": F(1000, 3600), "mph": 5280 * ft / 3600, "kn": F(1852, 3600), "fts": ft},
    "time": {"msec": F(1, 1000), "s": F(1), "min": F(60), "h": F(3600), "d": F(86400), "wk": F(7 * 86400)},
    "data": {"bit": F(1, 8), "B": F(1), "kB": F(10**3), "MB": F(10**6), "GB": F(10**9), "TB": F(10**12), "KiB": F(2**10), "MiB": F(2**20), "GiB": F(2**30), "TiB": F(2**40)},
    "pressure": {"Pa": F(1), "kPa": F(1000), "bar": F(10**5), "atm": F(101325), "psi": lbf / inch**2, "mmHg": F(101325, 760)},
    "energy": {"J": F(1), "kJ": F(1000), "cal": F(4184, 1000), "kcal": F(4184), "Wh": F(3600), "kWh": F(3600000), "BTU": F(105505585262, 10**8)},
}
temp_to_k = {"K": lambda v: v, "C": lambda v: v + F(27315, 100), "F": lambda v: (v + F(45967, 100)) * 5 / 9}
temp_from_k = {"K": lambda k: k, "C": lambda k: k - F(27315, 100), "F": lambda k: k * 9 / 5 - F(45967, 100)}


def fmt(x: F, digits: int) -> str:
    d = Decimal(x.numerator) / Decimal(x.denominator)
    q = d.quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP)
    s = format(q, "f")
    if "." in s:
        s = s.rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


rnd = random.Random(7)
vals = ["1", "0", "-3.5", "12.345", "1e3", "0.001", "123456789.123456789", "-0.000001", "42", "2.5e-4"]
cases = []
for c, units in cat.items():
    for a, b in itertools.permutations(units, 2):
        v = rnd.choice(vals)
        digits = rnd.choice([0, 3, 9, 12])
        out = F(Decimal(v)) * units[a] / units[b]
        cases.append({"cat": c, "from": a, "to": b, "in": v, "digits": digits, "out": fmt(out, digits)})
for a, b in itertools.permutations(temp_to_k, 2):
    for v in ["0", "100", "-40", "37", "-273.15", "-459.67", "98.6", "0.1"]:
        k = temp_to_k[a](F(Decimal(v)))
        if k < 0:
            continue
        cases.append({"cat": "temperature", "from": a, "to": b, "in": v, "digits": 9, "out": fmt(temp_from_k[b](k), 9)})
Path(__file__).resolve().parent.parent.joinpath("src/lib/dev/units.fixtures.json").write_text(json.dumps(cases) + "\n")
print(len(cases), "cases")
