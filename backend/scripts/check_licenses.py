"""Check licenses of the runtime dependency closure of requirements.txt against an allowlist.

Run inside an environment where the runtime requirements are installed.
"""

import re
import sys
from importlib.metadata import PackageNotFoundError, metadata, requires
from pathlib import Path

ALLOW = (
    "mit",
    "bsd",
    "apache",
    "isc",
    "psf",
    "python software foundation",
    "hpnd",
    "mit-cmu",
    "unlicense",
)


def norm(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def license_of(name: str) -> str:
    md = metadata(name)
    parts = [md.get("License-Expression") or ""]
    parts += [
        c.split("::")[-1].strip() for c in md.get_all("Classifier") or [] if "License ::" in c
    ]
    if not parts[0]:
        lic = md.get("License") or ""
        parts.append(lic.splitlines()[0] if lic else "")
    return "; ".join(p for p in parts if p) or "UNKNOWN"


def closure(roots: list[str]) -> dict[str, str]:
    seen: dict[str, str] = {}
    stack = list(roots)
    while stack:
        name = norm(stack.pop())
        if name in seen:
            continue
        try:
            seen[name] = license_of(name)
            for req in requires(name) or []:
                if "extra ==" in req:
                    continue
                stack.append(re.split(r"[ ;<>=!~\[(]", req, maxsplit=1)[0])
        except PackageNotFoundError:
            seen[name] = "NOT INSTALLED (marker-excluded?)"
    return seen


def main() -> int:
    roots = [
        re.split(r"[=<>!~ ]", line, maxsplit=1)[0]
        for line in Path("requirements.txt").read_text().splitlines()
        if line.strip() and not line.startswith(("#", "-"))
    ]
    bad = []
    result = closure(roots)
    for name, lic in sorted(result.items()):
        flag = "" if any(a in lic.lower() for a in ALLOW) else "  <-- REVIEW"
        print(f"{name:28} {lic}{flag}")
        if flag and not lic.startswith("NOT INSTALLED"):
            bad.append(name)
    print(f"\n{len(result)} runtime packages checked; {len(bad)} need review")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
