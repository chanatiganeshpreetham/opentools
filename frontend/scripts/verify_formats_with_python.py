"""Check OpenTools YAML/TOML output with independent readers: PyYAML (YAML 1.1) and tomllib (stdlib).

Dev-only (pip install pyyaml). Usage: python scripts/verify_formats_with_python.py dump.json
The dump is a list of {value, yaml, toml} written by a throwaway vitest. Exits 1 on any mismatch.
"""

import json
import sys
import tomllib

import yaml

cases = json.load(open(sys.argv[1], encoding="utf-8"))
bad = 0
for c in cases:
    got_yaml = yaml.safe_load(c["yaml"])  # PyYAML implements YAML 1.1 (yes/no/on/off, dates, octals)
    got_toml = tomllib.loads(c["toml"])
    for name, got in (("yaml", got_yaml), ("toml", got_toml)):
        if got != c["value"]:
            bad += 1
            print("MISMATCH", name, json.dumps(c["value"], ensure_ascii=False), "->", repr(got))
print(f"{len(cases)} cases, {bad} mismatches")
sys.exit(1 if bad else 0)
