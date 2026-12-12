"""Independent oracle for the loan calculator, written with decimal.Decimal (100 digits) and the same stated rounding rule.
Usage (from frontend/): python scripts/gen_loan_fixtures.py -> src/lib/dev/loan.fixtures.json (committed)
Rule: payment = annuity payment rounded half up to the cent; interest each period = balance x rate rounded half up to the cent;
the final payment clears the balance.
"""
import json
import random
from decimal import ROUND_HALF_UP, Decimal, getcontext
from pathlib import Path

getcontext().prec = 100
C = Decimal("0.01")
rnd = random.Random(1105)


def q(x):
    return x.quantize(C, rounding=ROUND_HALF_UP)


def run(P, rate, n, ppy):
    P, rate = Decimal(P), Decimal(rate)
    r = rate / 100 / ppy
    pay = q(P / n) if r == 0 else q(P * r / (1 - (1 + r) ** -n))
    bal = P
    rows = []
    paid = Decimal(0)
    for k in range(1, n + 1):
        interest = q(bal * r)
        payment = pay
        principal = payment - interest
        if k == n or principal >= bal:
            principal = bal
            payment = bal + interest
        bal -= principal
        paid += payment
        rows.append([k, f"{payment:.2f}", f"{interest:.2f}", f"{principal:.2f}", f"{bal:.2f}"])
        if bal == 0:
            break
    return {"payment": f"{pay:.2f}", "totalPaid": f"{paid:.2f}", "totalInterest": f"{paid - P:.2f}", "rows": rows}


cases = []
fixed = [("200000", "6", 360, 12), ("100000", "5", 360, 12), ("1000", "0", 12, 12), ("1", "5", 1, 12), ("50000", "12.5", 60, 12), ("10000", "0.001", 24, 12)]
params = fixed + [
    (f"{rnd.randint(1, 5_000_000)}.{rnd.randint(0, 99):02d}", rnd.choice(["0", "1.5", "3.25", "7", "9.99", "18", "29.9", "0.01", "100"]), rnd.randint(1, 480), rnd.choice([12, 26, 52, 4, 2, 1]))
    for _ in range(150)
]
for P, rate, n, ppy in params:
    cases.append({"principal": P, "rate": rate, "n": n, "ppy": ppy, **run(P, rate, n, ppy)})
Path(__file__).resolve().parent.parent.joinpath("src/lib/dev/loan.fixtures.json").write_text(json.dumps(cases) + "\n")
print(len(cases), "cases")
