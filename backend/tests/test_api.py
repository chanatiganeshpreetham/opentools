from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def test_health(client: TestClient) -> None:
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}
    assert "x-request-id" in r.headers


def test_ready_ok(client: TestClient) -> None:
    r = client.get("/api/v1/ready")
    assert r.status_code == 200
    assert r.json() == {"status": "ready", "checks": {"temp_dir_writable": True}}


def test_ready_not_ready(tmp_path: Path) -> None:
    app = create_app(Settings(temp_dir=tmp_path / "jobs"))
    app.state.storage.is_writable = lambda: False
    with TestClient(app) as c:
        r = c.get("/api/v1/ready")
    assert r.status_code == 503
    assert r.json()["status"] == "not_ready"


def test_tools_list_exposes_metadata(client: TestClient) -> None:
    r = client.get("/api/v1/tools")
    assert r.status_code == 200
    tool = next(t for t in r.json() if t["id"] == "json-formatter")
    assert tool["processing_mode"] == "browser"
    assert tool["availability"] == "planned"
    assert "Nothing is uploaded" in tool["privacy"]


def test_tool_detail(client: TestClient) -> None:
    assert client.get("/api/v1/tools/json-formatter").status_code == 200


def test_unknown_tool_envelope(client: TestClient) -> None:
    r = client.get("/api/v1/tools/nope", headers={"X-Request-ID": "abcdefgh12345678"})
    assert r.status_code == 404
    body = r.json()["error"]
    assert body == {
        "code": "not_found",
        "message": "Tool not found.",
        "request_id": "abcdefgh12345678",
    }


def test_unknown_route_envelope(client: TestClient) -> None:
    r = client.get("/api/v1/zzz")
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "not_found"


def test_malformed_request_id_replaced(client: TestClient) -> None:
    r = client.get("/api/v1/health", headers={"X-Request-ID": "bad id\t!"})
    assert r.headers["x-request-id"] != "bad id\t!"


def test_unhandled_error_has_no_leak(settings: Settings) -> None:
    app: FastAPI = create_app(settings)

    @app.get("/boom")
    def boom() -> None:
        raise RuntimeError("secret /etc/passwd detail")

    with TestClient(app, raise_server_exceptions=False) as c:
        r = c.get("/boom")
    assert r.status_code == 500
    text = r.text
    assert "secret" not in text and "passwd" not in text and "Traceback" not in text
    assert r.json()["error"]["code"] == "internal_error"


def test_method_not_allowed_envelope(client: TestClient) -> None:
    r = client.post("/api/v1/health")
    assert r.status_code == 405
    assert "error" in r.json()


def test_production_hides_docs(tmp_path: Path) -> None:
    app = create_app(Settings(temp_dir=tmp_path / "j", env="production"))
    with TestClient(app) as c:
        assert c.get("/docs").status_code == 404


def test_openapi_available(client: TestClient) -> None:
    assert "/api/v1/tools" in client.get("/api/v1/openapi.json").json()["paths"]
