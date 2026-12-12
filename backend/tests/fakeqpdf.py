"""A TEST-ONLY stand-in for the qpdf command line, built on pypdf (+ cryptography as test oracle).

It exists so the service plumbing (argument and secret handling, error mapping, cleanup, rate
limits) can be tested where the real qpdf is not installed. It is NOT evidence that real qpdf
behaves this way; test_lock_qpdf.py runs the same scenarios against the real binary when present.
Every invocation is appended to calls.jsonl next to this script's wrapper directory.
Behaviour flags are files in that directory: slow.flag, crash.flag, plain_output.flag.
"""

import json
import stat
import sys
import time
from pathlib import Path

from pypdf import PdfReader, PdfWriter

HERE = Path(sys.argv[0]).resolve().parent
KNOWN = {
    "--print=full", "--print=none", "--extract=y", "--extract=n", "--assemble=y", "--assemble=n",
    "--modify-other=y", "--modify-other=n", "--annotate=y", "--annotate=n", "--form=y", "--form=n",
}  # fmt: skip


def fail(msg: str, code: int = 2) -> None:
    sys.stderr.write(msg + "\n")
    raise SystemExit(code)


def main() -> None:
    argv = sys.argv[1:]
    entry: dict[str, object] = {"argv": argv, "files": {}}
    expanded: list[str] = []
    for a in argv:
        if a.startswith("@"):
            p = Path(a[1:])
            text = p.read_text("utf-8")
            entry["files"][a] = {"text": text, "mode": stat.S_IMODE(p.stat().st_mode)}  # type: ignore[index]
            expanded += text.splitlines()
        else:
            if a.startswith("--password-file="):
                entry["files"][a] = {"text": Path(a.split("=", 1)[1]).read_text("utf-8")}  # type: ignore[index]
            expanded.append(a)
    with (HERE / "calls.jsonl").open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(entry) + "\n")
    if (HERE / "slow.flag").exists():
        time.sleep(4)
    if (HERE / "crash.flag").exists():
        fail("segmentation fault", 139)

    pw = ""
    paths: list[str] = []
    mode = ""
    i = 0
    while i < len(expanded):
        a = expanded[i]
        if a.startswith("--password-file="):
            pw = Path(a.split("=", 1)[1]).read_text("utf-8")
        elif a == "--encrypt":
            mode = "encrypt"
            user, owner, bits = expanded[i + 1 : i + 4]
            i += 3
            assert bits == "256"
        elif a in ("--is-encrypted", "--show-npages", "--check", "--show-encryption", "--decrypt"):
            mode = a
        elif a == "--":
            pass
        elif a.startswith("--"):
            if a not in KNOWN:
                fail(f"unknown option {a}")
        else:
            paths.append(a)
        i += 1

    src = paths[0]
    try:
        reader = PdfReader(src)
    except Exception:
        fail(f"{src}: unable to find trailer dictionary; file is damaged")
    if mode == "--is-encrypted":
        raise SystemExit(0 if reader.is_encrypted else 2)
    if reader.is_encrypted and reader.decrypt(pw) == 0:
        fail(f"{src}: invalid password (given: {pw})")  # worst case: stderr echoes the secret
    if len(reader.pages) == 0:
        fail(f"{src}: no pages found")
    if mode == "--show-npages":
        print(len(reader.pages))
    elif mode == "--check":
        print("No syntax or stream encoding errors found")
    elif mode == "--show-encryption":
        if not reader.is_encrypted:
            print("File is not encrypted")
        else:
            enc = reader.trailer["/Encrypt"]
            print(f"R = {enc['/R']}")  # type: ignore[index]
            print("stream encryption method: " + ("AESv3" if enc["/V"] == 5 else "other"))  # type: ignore[index]
    elif mode == "--decrypt":
        w = PdfWriter(clone_from=reader)
        with Path(paths[1]).open("wb") as fh:
            w.write(fh)
    elif mode == "encrypt":
        w = PdfWriter(clone_from=reader)
        if not (HERE / "plain_output.flag").exists():
            w.encrypt(user, owner, algorithm="AES-256")
        with Path(paths[1]).open("wb") as fh:
            w.write(fh)
    else:
        fail("usage")


main()
