"""protect-pdf / unlock-pdf through the HTTP API, with a pypdf-based stand-in for qpdf.

The stand-in (tests/fakeqpdf.py) lets these tests check our plumbing: secret handling, error
mapping, cleanup, limits and logging. Behaviour of the REAL qpdf is covered by test_lock_qpdf.py,
which runs only when the qpdf binary exists.
"""

import logging
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from tests.lockutil import calls, encrypt, install_fake_qpdf, make_text_pdf, read, sizes, texts

PROTECT = "/api/v1/tools/protect-pdf"
UNLOCK = "/api/v1/tools/unlock-pdf"
MARK = "Zq9!marker-Pw"


@pytest.fixture
def fake_dir(tmp_path: Path) -> Path:
    d = tmp_path / "fake"
    install_fake_qpdf(d)
    return d


def make_client(tmp_path: Path, fake_dir: Path, **kw: Any) -> TestClient:
    wrapper = fake_dir / ("qpdf.cmd" if (fake_dir / "qpdf.cmd").exists() else "qpdf")
    base: dict[str, Any] = {
        "temp_dir": tmp_path / "jobs",
        "env": "development",
        "qpdf_path": str(wrapper),
        "rate_limit_password_requests": 1000,
        "rate_limit_write_requests": 1000,
        "lockout_client_failures": 1000,
    }
    base.update(kw)
    return TestClient(create_app(Settings(**base)), raise_server_exceptions=False)


@pytest.fixture
def client(tmp_path: Path, fake_dir: Path) -> Iterator[TestClient]:
    with make_client(tmp_path, fake_dir) as c:
        yield c


def jobs_left(tmp_path: Path) -> list[Path]:
    return list((tmp_path / "jobs").iterdir())


def post(
    c: TestClient,
    url: str,
    pdf: bytes,
    data: dict[str, str] | None = None,
    ctype: str | None = "application/pdf",
    filename: str = "x.pdf",
) -> Any:
    files = {"file": (filename, pdf, ctype)} if ctype is not None else {"file": (filename, pdf)}
    return c.post(url, data=data or {}, files=files)


def protect(c: TestClient, pdf: bytes, password: str = "pw1", **extra: str) -> Any:
    return post(c, PROTECT, pdf, {"password": password, **extra})


def unlock(c: TestClient, pdf: bytes, password: str = "") -> Any:
    return post(c, UNLOCK, pdf, {"password": password})


def code(r: Any) -> str:
    return str(r.json()["error"]["code"])


SRC = make_text_pdf(3)


# ---------------------------------------------------------------- protect: success paths


def test_protect_roundtrip_preserves_pages_text_metadata(
    client: TestClient, tmp_path: Path
) -> None:
    r = protect(client, SRC, "pw1")
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "application/pdf"
    assert r.headers["content-disposition"] == 'attachment; filename="protected.pdf"'
    assert r.headers["cache-control"] == "no-store"
    out = read(r.content)
    assert out.is_encrypted
    assert out.decrypt("") == 0  # not openable without the password
    assert out.decrypt("pw1") != 0
    assert len(out.pages) == 3
    assert texts(out) == texts(read(SRC))
    assert sizes(out) == sizes(read(SRC))
    assert out.metadata is not None and out.metadata.title == "Quarterly Report"
    assert out.metadata.author == "Test Author"
    assert jobs_left(tmp_path) == []


def test_protect_output_is_aes256_r6(client: TestClient) -> None:
    enc = read(protect(client, SRC).content).trailer["/Encrypt"]
    assert (enc["/V"], enc["/R"]) == (5, 6)  # type: ignore[index]


def test_protect_flags_and_random_owner_in_option_file(client: TestClient, fake_dir: Path) -> None:
    r = protect(
        client, SRC, "pw1", allow_print="false", allow_copy="false", allow_modify="true",
        allow_annotate="false",
    )  # fmt: skip
    assert r.status_code == 200
    enc_call = next(c for c in calls(fake_dir) if any(a.startswith("@") for a in c["argv"]))  # type: ignore[attr-defined]
    ((_, info),) = enc_call["files"].items()  # type: ignore[attr-defined]
    lines = info["text"].splitlines()
    assert lines[:2] == ["--encrypt", "pw1"]
    assert lines[3] == "256"
    assert len(lines[2]) == 32 and lines[2] != "pw1"  # random owner password
    assert set(lines[4:10]) == {
        "--print=none",
        "--extract=n",
        "--assemble=y",
        "--modify-other=y",
        "--annotate=n",
        "--form=n",
    }
    assert lines[10] == "--"


def test_protect_with_owner_password(client: TestClient, fake_dir: Path) -> None:
    r = protect(client, SRC, "pw1", owner_password="own2")
    assert r.status_code == 200
    out = read(r.content)
    assert out.decrypt("own2") != 0
    enc_call = next(c for c in calls(fake_dir) if any(a.startswith("@") for a in c["argv"]))  # type: ignore[attr-defined]
    ((_, info),) = enc_call["files"].items()  # type: ignore[attr-defined]
    assert info["text"].splitlines()[2] == "own2"


@pytest.mark.skipif(
    __import__("sys").platform == "win32", reason="POSIX file modes are not enforced on Windows"
)
def test_secret_files_are_0600(client: TestClient, fake_dir: Path) -> None:
    protect(client, SRC)
    unlock(client, encrypt(SRC, "pw"), "pw")
    modes = [
        i["mode"]
        for c in calls(fake_dir)
        for i in c["files"].values()  # type: ignore[attr-defined]
        if "mode" in i
    ]
    assert modes and all(m == 0o600 for m in modes)


@pytest.mark.parametrize("pw", ["pässwörd", "密码密码", "emoji-🔑-key", "a b c", "x" * 127])
def test_protect_unicode_and_boundary_length(client: TestClient, pw: str) -> None:
    r = protect(client, SRC, pw)
    assert r.status_code == 200, r.text
    assert read(r.content).decrypt(pw) != 0


def test_protect_ignores_hostile_client_filename(client: TestClient, tmp_path: Path) -> None:
    r = post(client, PROTECT, SRC, {"password": "pw1"}, filename="../../résumé 你好.pdf")
    assert r.status_code == 200
    assert "résumé" not in r.headers["content-disposition"]
    assert jobs_left(tmp_path) == []


# ---------------------------------------------------------------- protect: rejections


def test_protect_already_encrypted_any_kind(client: TestClient, tmp_path: Path) -> None:
    for pdf in (
        encrypt(SRC, "u", "o"),
        encrypt(SRC, "u", "o", "AES-128"),
        encrypt(SRC, "u", "o", "RC4-128"),
        encrypt(SRC, "", "owneronly"),  # owner-only
    ):
        r = protect(client, pdf)
        assert r.status_code == 422 and code(r) == "already_encrypted"
        assert "Unlock PDF" in r.json()["error"]["message"]
    assert jobs_left(tmp_path) == []


@pytest.mark.parametrize(
    "fields",
    [
        {},  # missing password
        {"password": ""},
        {"password": "x" * 128},
        {"password": "a\nb"},
        {"password": "a\rb"},
        {"password": "a\x00b"},
        {"password": " lead"},
        {"password": "trail "},
        {"password": "-dash"},
        {"password": "@at"},
        {"password": "#hash"},
        {"password": "ok", "owner_password": "ok"},
        {"password": "ok", "owner_password": "-bad"},
        {"password": "ok", "allow_print": "maybe"},
        {"password": "ok", "surprise": "1"},
    ],
)
def test_protect_validation_errors(
    client: TestClient, tmp_path: Path, fields: dict[str, str]
) -> None:
    r = post(client, PROTECT, SRC, fields)
    assert r.status_code == 400 and code(r) == "validation_error"
    assert jobs_left(tmp_path) == []  # no job directory was even created


def test_protect_password_bytes_not_chars(client: TestClient) -> None:
    assert protect(client, SRC, "é" * 63).status_code == 200  # 126 bytes
    assert protect(client, SRC, "é" * 64).status_code == 400  # 128 bytes


def test_invalid_utf8_password_rejected(client: TestClient) -> None:
    body = (
        b'--B\r\nContent-Disposition: form-data; name="password"\r\n\r\n\xff\xfe\r\n'
        b'--B\r\nContent-Disposition: form-data; name="file"; filename="a.pdf"\r\n'
        b"Content-Type: application/pdf\r\n\r\n" + SRC + b"\r\n--B--\r\n"
    )
    r = client.post(
        PROTECT, content=body, headers={"Content-Type": "multipart/form-data; boundary=B"}
    )
    assert r.status_code == 400


def test_duplicate_field_rejected(client: TestClient) -> None:
    part = b'--B\r\nContent-Disposition: form-data; name="password"\r\n\r\nabc\r\n'
    body = (
        part + part + b'--B\r\nContent-Disposition: form-data; name="file"; filename="a.pdf"\r\n'
        b"Content-Type: application/pdf\r\n\r\n" + SRC + b"\r\n--B--\r\n"
    )
    r = client.post(
        PROTECT, content=body, headers={"Content-Type": "multipart/form-data; boundary=B"}
    )
    assert r.status_code == 400 and code(r) == "validation_error"


def test_missing_file_part(client: TestClient) -> None:
    r = client.post(
        PROTECT, data={"password": "abc"}, files={"other": ("a.pdf", SRC, "application/pdf")}
    )
    assert r.status_code == 400


@pytest.mark.parametrize("url", [PROTECT, UNLOCK])
def test_not_multipart_and_wrong_types(client: TestClient, tmp_path: Path, url: str) -> None:
    raw = client.post(url, content=SRC, headers={"Content-Type": "application/pdf"})
    assert raw.status_code == 415
    assert post(client, url, SRC, {"password": "pw1"}, ctype="text/plain").status_code == 415
    assert (
        post(client, url, SRC, {"password": "pw1"}, ctype=None, filename="x.bin").status_code == 415
    )
    assert post(client, url, b"MZ\x90\x00 not a pdf", {"password": "pw1"}).status_code == 415
    assert jobs_left(tmp_path) == []


@pytest.mark.parametrize("url", [PROTECT, UNLOCK])
def test_empty_corrupt_truncated(client: TestClient, tmp_path: Path, url: str) -> None:
    data = {"password": "pw1"}
    assert post(client, url, b"", data).status_code == 400
    corrupt = post(client, url, b"%PDF-1.7\nnot really a pdf\nstartxref\n0\n%%EOF", data)
    assert corrupt.status_code == 422 and code(corrupt) == "processing_error"
    cut = post(client, url, SRC[: len(SRC) // 2], data)
    assert cut.status_code == 422 and code(cut) == "processing_error"
    assert "Traceback" not in cut.text
    assert jobs_left(tmp_path) == []


@pytest.mark.parametrize("url", [PROTECT, UNLOCK])
def test_oversize_rejected(tmp_path: Path, fake_dir: Path, url: str) -> None:
    with make_client(tmp_path, fake_dir, max_upload_mb=1) as c:
        big = b"%PDF-1.4\n" + b"0" * (1024 * 1024 + 1)
        r = post(c, url, big, {"password": "pw1"})
        assert r.status_code == 413 and code(r) == "limit_exceeded"
        huge = c.post(
            url,
            data={"password": "a"},
            files={"file": ("a.pdf", b"x" * 1_200_000, "application/pdf")},
        )
        assert huge.status_code == 413
        assert jobs_left(tmp_path) == []


def test_page_limit(tmp_path: Path, fake_dir: Path) -> None:
    with make_client(tmp_path, fake_dir, max_pdf_pages=3) as c:
        assert protect(c, make_text_pdf(3)).status_code == 200
        r = protect(c, make_text_pdf(4))
        assert r.status_code == 413 and code(r) == "limit_exceeded"
        assert jobs_left(tmp_path) == []


# ---------------------------------------------------------------- unlock: success paths


@pytest.mark.parametrize("alg", ["AES-256", "AES-256-R5", "AES-128", "RC4-128", "RC4-40"])
def test_unlock_each_encryption_type(client: TestClient, tmp_path: Path, alg: str) -> None:
    r = unlock(client, encrypt(SRC, "secret", "owner", alg), "secret")
    assert r.status_code == 200, r.text
    assert r.headers["content-disposition"] == 'attachment; filename="unlocked.pdf"'
    out = read(r.content)
    assert not out.is_encrypted
    assert b"/Encrypt" not in r.content
    assert len(out.pages) == 3
    assert texts(out) == texts(read(SRC))
    assert sizes(out) == sizes(read(SRC))
    assert out.metadata is not None and out.metadata.title == "Quarterly Report"
    assert jobs_left(tmp_path) == []


def test_unlock_with_owner_password(client: TestClient) -> None:
    assert unlock(client, encrypt(SRC, "user", "owner"), "owner").status_code == 200


def test_unlock_owner_only_with_blank_password(client: TestClient) -> None:
    r = unlock(client, encrypt(SRC, "", "owneronly"), "")
    assert r.status_code == 200
    assert not read(r.content).is_encrypted


@pytest.mark.parametrize(
    "pw", ["pässwörd", "密码密码", "🔑key", "--help", "-x", "@/etc/passwd", ";rm -rf /", "a" * 127]
)
def test_unlock_odd_passwords_are_plain_text(client: TestClient, fake_dir: Path, pw: str) -> None:
    r = unlock(client, encrypt(SRC, pw, "own"), pw)
    assert r.status_code == 200, r.text
    wrong = unlock(client, encrypt(SRC, pw, "own"), pw[:-1] + "µ")
    assert wrong.status_code == 422 and code(wrong) == "wrong_password"
    for c in calls(fake_dir):
        assert not any(pw in a for a in c["argv"] if pw), c  # type: ignore[attr-defined]


def test_protect_then_unlock_roundtrip(client: TestClient) -> None:
    prot = protect(client, SRC, "round-trip").content
    out = read(unlock(client, prot, "round-trip").content)
    assert texts(out) == texts(read(SRC)) and sizes(out) == sizes(read(SRC))
    assert out.metadata is not None and out.metadata.author == "Test Author"


# ---------------------------------------------------------------- unlock: rejections


def test_unlock_wrong_password(client: TestClient, tmp_path: Path) -> None:
    r = unlock(client, encrypt(SRC, "right", "own"), "wrong")
    assert r.status_code == 422 and code(r) == "wrong_password"
    assert "wrong" not in r.json()["error"]["message"].lower()
    assert jobs_left(tmp_path) == []


def test_unlock_blank_password_on_user_password_file(client: TestClient) -> None:
    r = unlock(client, encrypt(SRC, "right", "own"), "")
    assert r.status_code == 422 and code(r) == "password_required"


def test_unlock_unencrypted_is_error_without_output(client: TestClient, tmp_path: Path) -> None:
    r = unlock(client, SRC, "anything")
    assert r.status_code == 422 and code(r) == "not_encrypted"
    assert r.headers["content-type"].startswith("application/json")
    assert jobs_left(tmp_path) == []


def test_unlock_password_too_long(client: TestClient, tmp_path: Path, fake_dir: Path) -> None:
    r = unlock(client, encrypt(SRC, "pw"), "p" * 10_000)
    assert r.status_code == 400 and code(r) == "validation_error"
    assert calls(fake_dir) == []  # rejected before qpdf was started
    assert unlock(client, encrypt(SRC, "pw"), "p" * 256).status_code == 422
    assert unlock(client, encrypt(SRC, "pw"), "p" * 257).status_code == 400


def test_unlock_control_chars_rejected(client: TestClient) -> None:
    assert unlock(client, encrypt(SRC, "pw"), "a\nb").status_code == 400


# ---------------------------------------------------------------- failure cleanup


def test_timeout_kills_and_cleans(tmp_path: Path, fake_dir: Path) -> None:
    (fake_dir / "slow.flag").write_text("x")
    with make_client(tmp_path, fake_dir, job_timeout_seconds=1) as c:
        r = protect(c, SRC)
        assert r.status_code == 504 and code(r) == "timeout"
        assert jobs_left(tmp_path) == []


def test_qpdf_crash_is_processing_error_and_cleans(tmp_path: Path, fake_dir: Path) -> None:
    (fake_dir / "crash.flag").write_text("x")
    with make_client(tmp_path, fake_dir) as c:
        for r in (protect(c, SRC, MARK), unlock(c, encrypt(SRC, MARK), MARK)):
            assert r.status_code == 422 and code(r) == "processing_error"
            assert "segmentation" not in r.text
        assert jobs_left(tmp_path) == []


def test_output_that_fails_verification_is_not_returned(tmp_path: Path, fake_dir: Path) -> None:
    (fake_dir / "plain_output.flag").write_text("x")  # "qpdf" forgets to encrypt
    with make_client(tmp_path, fake_dir) as c:
        r = protect(c, SRC)
        assert r.status_code == 422 and code(r) == "processing_error"
        assert not r.headers["content-type"].startswith("application/pdf")
        assert jobs_left(tmp_path) == []


def test_missing_qpdf_binary(tmp_path: Path) -> None:
    s = Settings(temp_dir=tmp_path / "jobs", qpdf_path=str(tmp_path / "nope"))
    with TestClient(create_app(s), raise_server_exceptions=False) as c:
        r = protect(c, SRC)
        assert r.status_code == 503 and code(r) == "tool_unavailable"
        assert str(tmp_path) not in r.text
        assert list((tmp_path / "jobs").iterdir()) == []


# ---------------------------------------------------------------- secrecy


def test_password_never_in_argv_logs_responses_or_job_names(
    tmp_path: Path, fake_dir: Path, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    seen: list[str] = []
    with make_client(tmp_path, fake_dir, lockout_client_failures=1000) as c:
        responses = [
            protect(c, SRC, MARK, owner_password=MARK + "-owner"),
            protect(c, encrypt(SRC, MARK), MARK),  # already encrypted
            unlock(c, encrypt(SRC, MARK + "x"), MARK),  # wrong password (fake echoes it on stderr)
            unlock(c, encrypt(SRC, MARK), MARK),  # success
            unlock(c, SRC, MARK),  # not encrypted
            unlock(c, b"%PDF-1.4 broken", MARK),
            post(c, PROTECT, SRC, {"password": MARK + "\n"}),  # validation error
        ]
        for r in responses:
            seen.append(r.text if r.headers["content-type"].startswith("application/json") else "")
            seen.append(str(dict(r.headers)))
        seen.append(caplog.text)
        seen.append(" ".join(p.name for p in (tmp_path / "jobs").rglob("*")))
    blob = "\n".join(seen)
    assert MARK not in blob and MARK[:8] not in blob
    # logging did happen (the check above is not vacuous)
    assert "POST /api/v1/tools/protect-pdf" in caplog.text
    for call in calls(fake_dir):
        assert MARK not in " ".join(call["argv"])  # type: ignore[arg-type]


def test_unhandled_exception_text_has_no_secret(
    tmp_path: Path,
    fake_dir: Path,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    def boom(*_: object, **__: object) -> bytes:
        raise RuntimeError("boom")

    monkeypatch.setattr("app.tools.pdf.lock.PdfLockService.protect", boom)
    with make_client(tmp_path, fake_dir) as c:
        r = protect(c, SRC, MARK)
        assert r.status_code == 500 and code(r) == "internal_error"
        assert MARK not in r.text + caplog.text


def test_form_parser_errors_do_not_echo_values(client: TestClient) -> None:
    r = post(client, PROTECT, SRC, {"password": MARK, "weird-" + MARK: "v"})
    assert r.status_code == 400 and MARK not in r.text


# ---------------------------------------------------------------- limits


def test_password_bucket_is_small_and_separate(tmp_path: Path, fake_dir: Path) -> None:
    with make_client(tmp_path, fake_dir, rate_limit_password_requests=6) as c:
        results = [protect(c, SRC).status_code for _ in range(6)]
        assert results == [200] * 6
        r = protect(c, SRC)
        assert r.status_code == 429 and code(r) == "rate_limited"
        assert int(r.headers["retry-after"]) >= 1
        assert unlock(c, encrypt(SRC, "p"), "p").status_code == 429  # shared by both endpoints
        assert c.get("/api/v1/tools").status_code == 200  # reads unaffected


def test_unlock_lockout_after_wrong_passwords(tmp_path: Path, fake_dir: Path) -> None:
    locked = encrypt(SRC, "right", "own")
    with make_client(tmp_path, fake_dir, lockout_client_failures=5) as c:
        assert [code(unlock(c, locked, f"bad{i}")) for i in range(5)] == ["wrong_password"] * 5
        before = len(calls(fake_dir))
        for _ in range(3):
            r = unlock(c, locked, "right")  # even the correct password is refused while locked out
            assert r.status_code == 429 and code(r) == "too_many_attempts"
            assert int(r.headers["retry-after"]) > 0
            assert "minute" in r.json()["error"]["message"]
        assert len(calls(fake_dir)) == before  # qpdf was never started for these
        assert protect(c, SRC).status_code == 200  # protect is unaffected
        assert jobs_left(tmp_path) == []


def test_blank_password_attempts_count_as_failures(tmp_path: Path, fake_dir: Path) -> None:
    locked = encrypt(SRC, "right", "own")
    with make_client(tmp_path, fake_dir, lockout_client_failures=2) as c:
        assert code(unlock(c, locked, "")) == "password_required"
        assert code(unlock(c, locked, "x")) == "wrong_password"
        assert code(unlock(c, locked, "right")) == "too_many_attempts"


def test_successful_unlocks_do_not_reset_or_count(tmp_path: Path, fake_dir: Path) -> None:
    with make_client(tmp_path, fake_dir, lockout_client_failures=2) as c:
        locked = encrypt(SRC, "right", "own")
        assert unlock(c, locked, "right").status_code == 200
        assert unlock(c, locked, "bad1").status_code == 422
        assert unlock(c, locked, "right").status_code == 200  # 1 failure < 2
        assert unlock(c, locked, "bad2").status_code == 422
        assert unlock(c, locked, "right").status_code == 429


def test_file_lockout_applies_across_clients(tmp_path: Path, fake_dir: Path) -> None:
    locked = encrypt(SRC, "right", "own")
    other = encrypt(SRC, "right2", "own")
    with make_client(tmp_path, fake_dir, lockout_file_failures=3) as c:
        app_attempts = c.app.state.attempts  # type: ignore[attr-defined]
        assert [code(unlock(c, locked, f"b{i}")) for i in range(3)] == ["wrong_password"] * 3
        # a different client address (simulated: the tracker keys on address + fingerprint)
        import hashlib

        fp = hashlib.sha256(locked).hexdigest()
        assert app_attempts.client_retry_after("203.0.113.9") == 0
        assert app_attempts.file_retry_after(fp) > 0
        assert code(unlock(c, locked, "right")) == "too_many_attempts"
        assert unlock(c, other, "right2").status_code == 200  # other files unaffected


def test_one_password_per_request_never_more(tmp_path: Path, fake_dir: Path) -> None:
    with make_client(tmp_path, fake_dir) as c:
        unlock(c, encrypt(SRC, "right", "own"), "bad")
        decrypts = [x for x in calls(fake_dir) if "--decrypt" in x["argv"]]  # type: ignore[operator]
        assert len(decrypts) == 1


def test_per_client_job_limit_and_busy(tmp_path: Path, fake_dir: Path) -> None:
    with make_client(tmp_path, fake_dir) as c:
        c.app.state.client_jobs["unknown"] = 1  # type: ignore[attr-defined]
        for r in (protect(c, SRC), unlock(c, encrypt(SRC, "p"), "p")):
            assert r.status_code == 429 and code(r) == "client_busy"
        c.app.state.client_jobs.clear()  # type: ignore[attr-defined]
        assert protect(c, SRC).status_code == 200
        assert c.app.state.client_jobs == {}  # type: ignore[attr-defined]  # slot released


def test_request_id_header_present(client: TestClient) -> None:
    assert protect(client, SRC).headers["x-request-id"]
    assert unlock(client, SRC).headers["x-request-id"]


def test_unlock_blank_password_exactly_as_the_browser_sends_it(client: TestClient) -> None:
    """Body layout captured from lock.ts's FormData (undici/browser style): the password part is
    present but empty, the file part comes last with the fixed name document.pdf."""
    boundary = "----formdata-undici-084392978979"
    body = (
        (
            f'--{boundary}\r\nContent-Disposition: form-data; name="password"\r\n\r\n\r\n'
            f'--{boundary}\r\nContent-Disposition: form-data; name="file"; '
            'filename="document.pdf"\r\nContent-Type: application/pdf\r\n\r\n'
        ).encode()
        + encrypt(SRC, "", "owneronly")
        + f"\r\n--{boundary}--\r\n".encode()
    )
    r = client.post(
        UNLOCK, content=body, headers={"Content-Type": f"multipart/form-data; boundary={boundary}"}
    )
    assert r.status_code == 200, r.text
    assert not read(r.content).is_encrypted
    assert texts(read(r.content)) == texts(read(SRC))
