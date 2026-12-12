"""Export the tool registry to frontend/src/generated/tools.json.

The frontend reads this static file, so tool pages still render when the API is down.
Run with --check to fail (exit 1) when the committed file is stale (used by CI).
"""

import json
import sys
from pathlib import Path

from app.registry.registry import build_default_registry

DEFAULT_OUT = Path(__file__).resolve().parents[2] / "frontend" / "src" / "generated" / "tools.json"


def render() -> str:
    tools = [t.model_dump(mode="json") for t in build_default_registry().list()]
    return json.dumps(tools, indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def main(argv: list[str]) -> int:
    check = "--check" in argv
    args = [a for a in argv if not a.startswith("--")]
    out = Path(args[0]) if args else DEFAULT_OUT
    text = render()
    if check:
        if not out.exists() or out.read_text(encoding="utf-8") != text:
            print(f"{out} is stale. Run: PYTHONPATH=. python scripts/export_tools.py")
            return 1
        print("tools.json is in sync with the registry.")
        return 0
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(text, encoding="utf-8", newline="\n")
    print(f"wrote {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
