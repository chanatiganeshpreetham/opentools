import io
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader

from app.core.config import Settings
from app.core.errors import JobTimeoutError
from app.main import create_app
from app.tools.runner import run_isolated
from tests.pdfutil import make_encrypted_pdf, make_pdf, make_redundant_pdf

URL = "/api/v1/tools/optimize-pdf"
PDF = {"Content-Type": "application/pdf"}


def post(c: TestClient, data: bytes, headers: dict[str, str] | None = PDF):  # type: ignore[no-untyped-def]
    return c.post(URL, content=data, headers=headers)


def jobs_left(settings: Settings) -> list[Path]:
    return list(settings.temp_dir.iterdir())


def test_reduces_and_preserves_pages(client: TestClient, settings: Settings) -> None:
    src = make_redundant_pdf(pages=3)
    r = post(client, src)
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "application/pdf"
    assert r.headers["x-optimization-result"] == "reduced"
    assert int(r.headers["x-original-size"]) == len(src)
    assert int(r.headers["x-optimized-size"]) == len(r.content) < len(src)
    out = PdfReader(io.BytesIO(r.content))
    assert len(out.pages) == 3
    # page order/dimensions preserved
    assert [int(p.mediabox.width) for p in out.pages] == [200, 201, 202]
    # content preserved after decompression
    assert out.pages[0].get_contents().get_data() == b"0 0 m 100 100 l S\n" * 4000  # type: ignore[union-attr]
    assert jobs_left(settings) == []


def test_no_gain_returns_original(client: TestClient) -> None:
    src = make_pdf([(100, 100)])
    r = post(client, src)
    assert r.status_code == 200
    assert r.headers["x-optimization-result"] == "no-gain"
    assert r.content == src


def test_encrypted_rejected(client: TestClient, settings: Settings) -> None:
    r = post(client, make_encrypted_pdf())
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "encrypted_pdf"
    assert jobs_left(settings) == []


def test_aes256_encrypted_rejected(client: TestClient) -> None:
    # PDF produced by another library (pdf-lib, AES-256): pypdf cannot even verify it without
    # the optional `cryptography` package, which must still surface as "encrypted", not "damaged".
    data = Path(__file__).with_name("fixtures").joinpath("aes256.pdf").read_bytes()
    r = post(client, data)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "encrypted_pdf"


def test_corrupt_pdf(client: TestClient, settings: Settings) -> None:
    r = post(client, b"%PDF-1.7\nthis is not really a pdf\n%%EOF")
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "processing_error"
    assert "Traceback" not in r.text
    assert jobs_left(settings) == []


def test_truncated_pdf(client: TestClient) -> None:
    src = make_redundant_pdf(pages=2)
    r = post(client, src[: len(src) // 2])
    assert r.status_code == 422


def test_empty_body(client: TestClient) -> None:
    assert post(client, b"").status_code == 400


def test_wrong_signature(client: TestClient) -> None:
    r = post(client, b"MZ" + b"\x00" * 100)
    assert r.status_code == 415


def test_wrong_content_type(client: TestClient) -> None:
    assert post(client, make_pdf([(10, 10)]), {"Content-Type": "image/png"}).status_code == 415
    assert post(client, make_pdf([(10, 10)]), {}).status_code == 415


def test_oversize_body(tmp_path: Path) -> None:
    s = Settings(temp_dir=tmp_path / "j", max_upload_mb=1)
    with TestClient(create_app(s)) as c:
        r = post(c, b"%PDF-" + b"0" * (1024 * 1024 + 10))
    assert r.status_code == 413
    assert r.json()["error"]["code"] == "limit_exceeded"


def test_too_many_pages(tmp_path: Path) -> None:
    s = Settings(temp_dir=tmp_path / "j", max_pdf_pages=2)
    with TestClient(create_app(s)) as c:
        r = post(c, make_pdf([(10, 10)] * 3))
    assert r.status_code == 413
    assert "more than 2 pages" in r.json()["error"]["message"]


def test_busy_when_no_slots(tmp_path: Path) -> None:
    s = Settings(temp_dir=tmp_path / "j", max_concurrent_jobs=1)
    app = create_app(s)
    with TestClient(app) as c:
        app.state.job_slots._value = 0
        r = post(c, make_pdf([(10, 10)]))
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "busy"


def test_timeout_kills_worker(tmp_path: Path) -> None:
    start = time.time()
    with pytest.raises(JobTimeoutError):
        run_isolated(_sleep_forever, (), timeout=1)
    assert time.time() - start < 15


def _sleep_forever() -> int:
    time.sleep(60)
    return 0


def test_response_headers(client: TestClient) -> None:
    r = post(client, make_redundant_pdf())
    assert r.headers["cache-control"] == "no-store"
    assert "attachment" in r.headers["content-disposition"]
    assert r.headers["x-content-type-options"] == "nosniff"


def test_unicode_and_large_page_dimensions(client: TestClient) -> None:
    r = post(client, make_pdf([(14400, 14400), (1, 1)]))
    assert r.status_code == 200
    assert len(PdfReader(io.BytesIO(r.content)).pages) == 2


def test_runner_reports_nonzero_exit() -> None:
    assert run_isolated(_exit_code_7, (), timeout=30) == 7


def _exit_code_7() -> int:
    return 7


def test_per_client_job_limit_rejects_a_second_simultaneous_job(client: TestClient) -> None:
    # The test client has no IP address, so every request is attributed to "unknown".
    client.app.state.client_jobs["unknown"] = 1  # type: ignore[attr-defined]
    r = post(client, make_pdf([(200, 200)]))
    assert r.status_code == 429
    assert r.json()["error"]["code"] == "client_busy"
    assert "already have a file" in r.json()["error"]["message"]
    # other clients are unaffected by this one's slot
    client.app.state.client_jobs.clear()  # type: ignore[attr-defined]
    assert post(client, make_pdf([(200, 200)])).status_code == 200


def test_per_client_slot_is_released_after_success_failure_and_rejection(
    client: TestClient,
) -> None:
    state = client.app.state.client_jobs  # type: ignore[attr-defined]
    assert post(client, make_pdf([(200, 200)])).status_code == 200
    assert state == {}
    assert post(client, b"not a pdf").status_code in (400, 415, 422)
    assert state == {}
    assert (
        post(client, make_pdf([(200, 200)]), headers={"Content-Type": "text/plain"}).status_code
        >= 400
    )
    assert state == {}
    for _ in range(3):  # repeated sequential jobs are never blocked by earlier ones
        assert post(client, make_pdf([(200, 200)])).status_code == 200


def test_per_client_limit_is_configurable(tmp_path: Path) -> None:
    s = Settings(temp_dir=tmp_path / "j", env="development", max_jobs_per_client=2)
    with TestClient(create_app(s), raise_server_exceptions=False) as c:
        c.app.state.client_jobs["unknown"] = 1  # type: ignore[attr-defined]
        assert post(c, make_pdf([(200, 200)])).status_code == 200
        c.app.state.client_jobs["unknown"] = 2  # type: ignore[attr-defined]
        assert post(c, make_pdf([(200, 200)])).status_code == 429
