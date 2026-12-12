"""Check that OpenTools' line diff is minimal by comparing its added/removed counts with `diff --minimal` (GNU diffutils).

Usage (from frontend/):
    OT_DIFF_DUMP=C:/tmp/diff.json npx vitest run src/lib/dev/diff.test.ts
    python scripts/verify_diff_with_gnudiff.py C:/tmp/diff.json
"""

import json
import subprocess
import sys
import tempfile
from pathlib import Path

cases = json.load(open(sys.argv[1], encoding="utf-8"))
bad = 0
with tempfile.TemporaryDirectory() as d:
    fa, fb = Path(d, "a.txt"), Path(d, "b.txt")
    for i, c in enumerate(cases):
        fa.write_text(c["a"] + ("\n" if c["a"] else ""), encoding="utf-8", newline="\n")
        fb.write_text(c["b"] + ("\n" if c["b"] else ""), encoding="utf-8", newline="\n")
        out = subprocess.run(
            ["diff", "--minimal", str(fa), str(fb)], capture_output=True, text=True, encoding="utf-8"
        ).stdout.splitlines()
        removed = sum(1 for line in out if line.startswith("< "))
        added = sum(1 for line in out if line.startswith("> "))
        if (added, removed) != (c["added"], c["removed"]):
            bad += 1
            print("MISMATCH", i, (added, removed), (c["added"], c["removed"]))
print(f"{len(cases)} random pairs, {bad} mismatches against diff --minimal")
sys.exit(1 if bad else 0)
