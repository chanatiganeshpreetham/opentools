"""Fuzz oracle for the CSV parser: random texts parsed by Python's csv.reader (independent implementation).

Usage (from frontend/): python scripts/gen_csv_fixtures.py   -> src/lib/dev/csv.fixtures.json (committed)
Blank lines are dropped on both sides (the tool skips them; csv.reader returns []). Texts with an unterminated quote
are kept; the test expects the tool to refuse them with an error instead of guessing.
"""

import csv
import io
import json
import random
from pathlib import Path

rnd = random.Random(4180)
alphabet = ['a', 'b', 'x y', '"', '""', ',', ',', '\n', '\r\n', '\r', ' ', '1', ';']
cases = []
for _ in range(2500):
    text = "".join(rnd.choice(alphabet) for _ in range(rnd.randint(0, 14)))
    rows = [r for r in csv.reader(io.StringIO(text, newline=""), delimiter=",") if r]
    cases.append({"text": text, "rows": rows})
Path(__file__).resolve().parent.parent.joinpath("src/lib/dev/csv.fixtures.json").write_text(json.dumps(cases) + "\n")
print(len(cases), "cases")
