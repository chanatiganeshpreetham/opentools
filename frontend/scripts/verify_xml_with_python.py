"""Check OpenTools' XML -> JSON mapping with an independent parser: Python's xml.etree.ElementTree.

Usage (from frontend/):
    OT_XML_DUMP=C:/tmp/xml_dump.json npx vitest run src/lib/convert/xml.test.ts
    python scripts/verify_xml_with_python.py C:/tmp/xml_dump.json

The mapping is re-implemented here from the documented rules, not copied from the TypeScript:
attributes -> "@name"; child elements -> key (repeats -> list); text-only element -> string;
text next to attributes/children -> "#text" (trimmed when child elements exist); empty -> "".
Exit code 1 on any mismatch.
"""

import json
import sys
import xml.etree.ElementTree as ET


def to_json(el: ET.Element):
    obj: dict = {}
    for k, v in el.attrib.items():
        obj["@" + k] = v
    text = el.text or ""
    for child in el:
        value = to_json(child)
        if child.tag in obj:
            cur = obj[child.tag]
            obj[child.tag] = cur + [value] if isinstance(cur, list) else [cur, value]
        else:
            obj[child.tag] = value
        text += child.tail or ""
    if not obj:
        return text
    if text.strip() != "":
        obj["#text"] = text.strip() if len(el) else text
    return obj


cases = json.load(open(sys.argv[1], encoding="utf-8"))
bad = 0
for c in cases:
    root = ET.fromstring(c["xml"].encode("utf-8"))
    mine = {root.tag: to_json(root)}
    if mine != c["json"]:
        bad += 1
        print("MISMATCH", json.dumps(c["xml"], ensure_ascii=False))
        print("  python:", json.dumps(mine, ensure_ascii=False))
        print("  ours:  ", json.dumps(c["json"], ensure_ascii=False))
print(f"{len(cases)} samples, {bad} mismatches")
sys.exit(1 if bad else 0)
