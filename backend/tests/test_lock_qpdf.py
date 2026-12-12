"""protect-pdf / unlock-pdf against the REAL qpdf binary, checked with qpdf and pypdf as oracles.

Skipped when qpdf is not installed. In CI (OPENTOOLS_REQUIRE_QPDF=1) a missing binary FAILS the
run instead, so these tests can never be skipped silently there.
"""

import os
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from tests.lockutil import make_text_pdf, qpdf_run, read, real_qpdf, sizes, texts

pytestmark = pytest.mark.skipif(
    real_qpdf() is None and not os.environ.get("OPENTOOLS_REQUIRE_QPDF"),
    reason="qpdf binary not installed (install it to run these tests)",
)

PROTECT = "/api/v1/tools/protect-pdf"
UNLOCK = "/api/v1/tools/unlock-pdf"
SRC = make_text_pdf(3)


def test_qpdf_is_installed_when_required() -> None:
    assert real_qpdf() is not None, "OPENTOOLS_REQUIRE_QPDF is set but qpdf is missing"


@pytest.fixture
def client(tmp_path: Path) -> Any:
    s = Settings(
        temp_dir=tmp_path / "jobs",
        rate_limit_password_requests=1000,
        rate_limit_write_requests=1000,
        lockout_client_failures=1000,
    )
    with TestClient(create_app(s), raise_server_exceptions=False) as c:
        yield c


def post(c: TestClient, url: str, pdf: bytes, **fields: str) -> Any:
    return c.post(url, data=fields, files={"file": ("a.pdf", pdf, "application/pdf")})


def make_encrypted(tmp_path: Path, *enc: str) -> bytes:
    src, dst = tmp_path / "plain.pdf", tmp_path / "enc.pdf"
    src.write_bytes(SRC)
    r = qpdf_run("--encrypt", *enc, "--", str(src), str(dst))
    assert r.returncode in (0, 3), r.stderr
    return dst.read_bytes()


def test_protect_output_checked_by_qpdf_and_pypdf(client: TestClient, tmp_path: Path) -> None:
    r = post(client, PROTECT, SRC, password="s3cret-pw", owner_password="own-pw")
    assert r.status_code == 200, r.text
    out = tmp_path / "out.pdf"
    out.write_bytes(r.content)
    info = qpdf_run("--show-encryption", "--password=s3cret-pw", str(out))
    assert info.returncode in (0, 3)
    assert "R = 6" in info.stdout and "AESv3" in info.stdout
    assert qpdf_run("--check", "--password=s3cret-pw", str(out)).returncode in (0, 3)
    assert qpdf_run("--show-npages", str(out)).returncode == 2  # no password: refused
    assert qpdf_run("--show-npages", "--password=wrong", str(out)).returncode == 2
    assert qpdf_run("--show-npages", "--password=own-pw", str(out)).stdout.strip() == "3"
    assert b"marker-text" not in r.content
    pdf = read(r.content)
    assert pdf.is_encrypted and pdf.decrypt("") == 0
    pdf = read(r.content, "s3cret-pw")
    assert texts(pdf) == texts(read(SRC)) and sizes(pdf) == sizes(read(SRC))
    assert pdf.metadata is not None and pdf.metadata.title == "Quarterly Report"
    assert list((tmp_path / "jobs").iterdir()) == []


def test_protect_permissions_are_recorded(client: TestClient, tmp_path: Path) -> None:
    r = post(client, PROTECT, SRC, password="pw-1", allow_print="false", allow_copy="false")
    assert r.status_code == 200, r.text
    out = tmp_path / "out.pdf"
    out.write_bytes(r.content)
    info = qpdf_run("--show-encryption", "--password=pw-1", str(out)).stdout
    assert "not allowed" in info


@pytest.mark.parametrize("pw", ["pässwörd", "密码密码", "key-🔑", "a b c", "p" * 127])
def test_protect_unicode_and_long_passwords_open_with_qpdf(
    client: TestClient, tmp_path: Path, pw: str
) -> None:
    r = post(client, PROTECT, SRC, password=pw)
    assert r.status_code == 200, r.text
    out, pwfile = tmp_path / "o.pdf", tmp_path / "pw.txt"
    out.write_bytes(r.content)
    pwfile.write_bytes(pw.encode("utf-8"))
    assert qpdf_run(f"--password-file={pwfile}", "--check", str(out)).returncode in (0, 3)


def test_protect_refuses_encrypted_input(client: TestClient, tmp_path: Path) -> None:
    enc = make_encrypted(tmp_path, "u", "o", "256")
    r = post(client, PROTECT, enc, password="new-pw")
    assert r.status_code == 422 and r.json()["error"]["code"] == "already_encrypted"


@pytest.mark.parametrize(
    "enc",
    [
        ("user1", "own1", "256"),
        ("user1", "own1", "128", "--use-aes=y"),
        ("user1", "own1", "128", "--allow-weak-crypto"),
        ("user1", "own1", "40", "--allow-weak-crypto"),
    ],
)
def test_unlock_real_encryption_types(
    client: TestClient, tmp_path: Path, enc: tuple[str, ...]
) -> None:
    r = post(client, UNLOCK, make_encrypted(tmp_path, *enc), password="user1")
    assert r.status_code == 200, r.text
    out = tmp_path / "unlocked.pdf"
    out.write_bytes(r.content)
    assert "File is not encrypted" in qpdf_run("--show-encryption", str(out)).stdout
    assert qpdf_run("--check", str(out)).returncode in (0, 3)
    assert b"/Encrypt" not in r.content
    pdf = read(r.content)
    assert not pdf.is_encrypted
    assert texts(pdf) == texts(read(SRC)) and sizes(pdf) == sizes(read(SRC))
    assert pdf.metadata is not None and pdf.metadata.author == "Test Author"
    assert list((tmp_path / "jobs").iterdir()) == []


def test_unlock_owner_only_with_blank_password(client: TestClient, tmp_path: Path) -> None:
    enc = make_encrypted(tmp_path, "", "owner-only", "256", "--print=none")
    r = post(client, UNLOCK, enc, password="")
    assert r.status_code == 200, r.text
    assert not read(r.content).is_encrypted


def test_unlock_wrong_blank_and_unencrypted(client: TestClient, tmp_path: Path) -> None:
    enc = make_encrypted(tmp_path, "right", "own", "256")
    wrong = post(client, UNLOCK, enc, password="wrong")
    assert wrong.status_code == 422 and wrong.json()["error"]["code"] == "wrong_password"
    blank = post(client, UNLOCK, enc, password="")
    assert blank.status_code == 422 and blank.json()["error"]["code"] == "password_required"
    plain = post(client, UNLOCK, SRC, password="x")
    assert plain.status_code == 422 and plain.json()["error"]["code"] == "not_encrypted"
    for r in (wrong, blank, plain):
        assert "qpdf" not in r.text.lower() and str(tmp_path) not in r.text


def test_protect_then_unlock_roundtrip(client: TestClient) -> None:
    prot = post(client, PROTECT, SRC, password="round-trip-pw").content
    out = read(post(client, UNLOCK, prot, password="round-trip-pw").content)
    assert texts(out) == texts(read(SRC)) and sizes(out) == sizes(read(SRC))


def test_truncated_and_corrupt(client: TestClient) -> None:
    for url in (PROTECT, UNLOCK):
        assert post(client, url, SRC[: len(SRC) // 2], password="x").status_code == 422
        assert (
            post(client, url, b"%PDF-1.7\njunk\nstartxref\n0\n%%EOF", password="x").status_code
            == 422
        )
