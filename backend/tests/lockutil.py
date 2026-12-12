"""Fixtures for the password tools: PDFs with text and metadata, and encrypted variants."""

import io
import json
import shutil
import stat
import subprocess
import sys
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject


def make_text_pdf(pages: int = 3, title: str = "Quarterly Report") -> bytes:
    w = PdfWriter()
    font = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        }
    )
    font_ref = w._add_object(font)
    for n in range(pages):
        page = w.add_blank_page(200 + n * 10, 300)
        stream = DecodedStreamObject()
        stream.set_data(f"BT /F1 12 Tf 20 200 Td (Hello page {n + 1} marker-text) Tj ET".encode())
        page[NameObject("/Contents")] = w._add_object(stream)
        page[NameObject("/Resources")] = DictionaryObject(
            {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font_ref})}
        )
    w.add_metadata({"/Title": title, "/Author": "Test Author", "/Subject": "Fixture"})
    buf = io.BytesIO()
    w.write(buf)
    return buf.getvalue()


def encrypt(pdf: bytes, user: str, owner: str | None = None, algorithm: str = "AES-256") -> bytes:
    w = PdfWriter(clone_from=PdfReader(io.BytesIO(pdf)))
    w.encrypt(user, owner, algorithm=algorithm)
    buf = io.BytesIO()
    w.write(buf)
    return buf.getvalue()


def read(pdf: bytes, password: str | None = None) -> PdfReader:
    r = PdfReader(io.BytesIO(pdf))
    if password is not None and r.is_encrypted:
        assert r.decrypt(password) != 0
    return r


def texts(r: PdfReader) -> list[str]:
    return [" ".join(p.extract_text().split()) for p in r.pages]


def sizes(r: PdfReader) -> list[tuple[int, int]]:
    return [(int(p.mediabox.width), int(p.mediabox.height)) for p in r.pages]


def install_fake_qpdf(directory: Path) -> Path:
    """Create a runnable wrapper around fakeqpdf.py inside ``directory``; return its path."""
    directory.mkdir(parents=True, exist_ok=True)
    script = Path(__file__).with_name("fakeqpdf.py")
    shutil.copy(script, directory / "fakeqpdf.py")
    if sys.platform == "win32":
        wrapper = directory / "qpdf.cmd"
        wrapper.write_text(f'@"{sys.executable}" "{directory / "fakeqpdf.py"}" %*\n')
    else:
        wrapper = directory / "qpdf"
        wrapper.write_text(
            f'#!/bin/sh\nexec "{sys.executable}" "{directory / "fakeqpdf.py"}" "$@"\n'
        )
        wrapper.chmod(wrapper.stat().st_mode | stat.S_IEXEC)
    return wrapper


def calls(directory: Path) -> list[dict[str, object]]:
    log = directory / "calls.jsonl"
    if not log.exists():
        return []
    return [json.loads(line) for line in log.read_text("utf-8").splitlines()]


def real_qpdf() -> str | None:
    return shutil.which("qpdf")


def qpdf_run(*args: str) -> subprocess.CompletedProcess[str]:
    exe = real_qpdf()
    assert exe
    return subprocess.run([exe, *args], capture_output=True, text=True, check=False)  # noqa: S603
