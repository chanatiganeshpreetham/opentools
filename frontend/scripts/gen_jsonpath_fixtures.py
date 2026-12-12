"""Oracle for JSONPath, JSON Patch apply and JSON Pointer, using jsonpath-rfc9535 2.2.0 (MIT) and jsonpatch 1.48 (BSD-3-Clause).
Both are dev-only tools, not project dependencies.

Usage (from frontend/): python scripts/gen_jsonpath_fixtures.py -> src/lib/dev/jsonpath.fixtures.json (committed)
Object keys avoid integer-looking strings, because JavaScript orders those first and would change result order.
"""
import copy
import json
import random
from pathlib import Path

import jsonpatch
import jsonpath_rfc9535 as jp

rnd = random.Random(9535)
KEYS = ["a", "b", "c", "d", "x y", "q'z", "é", "k~1", "p/q"]


def rval(depth=0):
    r = rnd.random()
    if depth > 3 or r < 0.35:
        return rnd.choice([None, True, False, 2, 3.5, -7, "s", "t u", ""])
    if r < 0.65:
        return [rval(depth + 1) for _ in range(rnd.randint(0, 5))]
    return {k: rval(depth + 1) for k in rnd.sample(KEYS, rnd.randint(0, 5))}


def qs(doc):
    out = []
    names = ["a", "b", "x y", "q'z", "é"]
    for _ in range(40):
        segs = []
        for _ in range(rnd.randint(1, 4)):
            t = rnd.random()
            if t < 0.2:
                segs.append("." + rnd.choice(["a", "b", "c", "d"]))
            elif t < 0.3:
                segs.append("." + rnd.choice(["a", "b"]) if False else ".*")
            elif t < 0.4:
                segs.append("[" + rnd.choice(["'x y'", "\"q'z\"", "'é'", "'a'"]) + "]")
            elif t < 0.55:
                segs.append("[%d]" % rnd.randint(-4, 4))
            elif t < 0.65:
                segs.append("[*]")
            elif t < 0.8:
                a = rnd.choice(["", str(rnd.randint(-5, 5))])
                b = rnd.choice(["", str(rnd.randint(-5, 5))])
                s = rnd.choice(["", ":" + str(rnd.choice([-2, -1, 1, 2, 3, 0]))])
                segs.append(f"[{a}:{b}{s}]")
            elif t < 0.9:
                segs.append(".." + rnd.choice(["a", "b", "c"]))
            else:
                segs.append(rnd.choice(["[0,2]", "['a','b']", "[1,-1,0]", "..[*]", "..*", "[ 0 , 1 ]"]))
        out.append("$" + "".join(segs))
    out += ["$", "$..*", "$..[0]", "$[*]", "$..a", "$[-1]", "$[::-1]", "$.a.b.c"]
    return out


query_cases = []
for _ in range(60):
    doc = rval()
    if not isinstance(doc, (list, dict)):
        doc = [doc, {"a": {"b": [1, 2]}}]
    for q in qs(doc):
        try:
            nodes = jp.find(q, doc)
            res = [{"path": n.path(), "value": n.value} for n in nodes]
            query_cases.append({"doc": doc, "q": q, "res": res})
        except Exception:
            pass

invalid = ["", "a", "$.", "$[", "$['a'", "$.a b", "$[?(@.a)]", "$[01]", "$[-0]", "$..", "$['a'}", "$.1a", "$[::x]"]
bad = []
for q in invalid:
    try:
        jp.find(q, {})
        bad.append({"q": q, "ok": True})
    except Exception:
        bad.append({"q": q, "ok": False})

# Patch application
def pointers(doc, base=""):
    out = [base]
    if isinstance(doc, dict):
        for k, v in doc.items():
            out += pointers(v, base + "/" + k.replace("~", "~0").replace("/", "~1"))
    elif isinstance(doc, list):
        for i, v in enumerate(doc):
            out += pointers(v, f"{base}/{i}")
        out.append(base + "/-")
    return out


def rop(doc):
    ps = pointers(doc)
    k = rnd.choice(["add", "add", "remove", "replace", "move", "copy", "test"])
    if k in ("add", "replace", "test"):
        return {"op": k, "path": rnd.choice(ps) if rnd.random() < 0.85 else "/zz/yy", "value": rval(2)}
    if k == "remove":
        return {"op": k, "path": rnd.choice(ps)}
    return {"op": k, "from": rnd.choice(ps), "path": rnd.choice(ps)}


patch_cases = []
for _ in range(900):
    doc = rval()
    if not isinstance(doc, (list, dict)):
        doc = {"a": [doc, 2], "b": {"c": "s"}}
    ops = [rop(doc) for _ in range(rnd.randint(1, 4))]
    try:
        res = jsonpatch.apply_patch(copy.deepcopy(doc), ops)
        patch_cases.append({"doc": doc, "ops": ops, "ok": True, "res": res})
    except Exception:
        patch_cases.append({"doc": doc, "ops": ops, "ok": False})

# Pairs for diff (the diff is checked by applying it with the oracle-verified applyPatch)
pairs = []
for _ in range(300):
    a = rval()
    b = copy.deepcopy(a) if rnd.random() < 0.5 else rval()
    if rnd.random() < 0.5 and isinstance(a, (list, dict)):
        b = copy.deepcopy(a)
        if isinstance(b, dict) and b:
            k = rnd.choice(list(b))
            b[k] = rval(2) if rnd.random() < 0.5 else b.pop(k)
        elif isinstance(b, list) and b:
            b.insert(rnd.randint(0, len(b)), rval(2))
    pairs.append({"a": a, "b": b})

Path(__file__).resolve().parent.parent.joinpath("src/lib/dev/jsonpath.fixtures.json").write_text(json.dumps({"query": query_cases, "invalid": bad, "patch": patch_cases, "pairs": pairs}) + "\n")
print(len(query_cases), "queries;", len(patch_cases), "patch cases;", len(pairs), "pairs;", sum(1 for p in patch_cases if p["ok"]), "patches ok")
