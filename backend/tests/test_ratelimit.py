import asyncio
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.ratelimit import RateLimiter, client_key, parse_networks
from app.main import create_app


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def make(tmp_path: Path, **kw: object) -> TestClient:
    s = Settings(temp_dir=tmp_path / "j", env="development", **kw)  # type: ignore[arg-type]
    return TestClient(create_app(s), raise_server_exceptions=False)


def test_limiter_window_rollover_and_independent_clients() -> None:
    clock = Clock()
    rl = RateLimiter(clock)
    assert [rl.check("a", "read", 3, 60)[0] for _ in range(3)] == [True] * 3
    ok, retry = rl.check("a", "read", 3, 60)
    assert not ok
    assert retry == 60
    assert rl.check("b", "read", 3, 60)[0]  # another client unaffected
    assert rl.check("a", "write", 3, 60)[0]  # another bucket unaffected
    clock.now += 59.2
    ok, retry = rl.check("a", "read", 3, 60)
    assert not ok
    assert retry == 1
    clock.now += 0.8
    assert rl.check("a", "read", 3, 60) == (True, 0)  # window rolled over exactly at 60 s


def test_limiter_memory_is_bounded(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.core.ratelimit.MAX_TRACKED_CLIENTS", 100)
    rl = RateLimiter(Clock())
    for i in range(1000):
        rl.check(f"10.0.{i // 250}.{i % 250}", "read", 5, 60)
    assert len(rl._hits) <= 100


def test_limiter_is_exact_under_concurrency() -> None:
    rl = RateLimiter(Clock())

    async def hit() -> bool:
        await asyncio.sleep(0)
        return rl.check("x", "read", 50, 60)[0]

    async def main() -> list[bool]:
        return await asyncio.gather(*(hit() for _ in range(500)))

    results = asyncio.run(main())
    assert sum(results) == 50


def test_client_key_trusts_forwarded_for_only_from_trusted_proxy() -> None:
    trusted = parse_networks("10.0.0.0/8, 192.168.1.5")
    # direct client lies about X-Forwarded-For: ignored
    assert client_key("203.0.113.9", "1.2.3.4", trusted) == "203.0.113.9"
    assert client_key("203.0.113.9", "1.2.3.4", []) == "203.0.113.9"
    # trusted proxy: rightmost untrusted entry wins, client-prepended entries are not believed
    assert client_key("10.1.1.1", "6.6.6.6, 198.51.100.7", trusted) == "198.51.100.7"
    assert client_key("10.1.1.1", "198.51.100.7, 10.2.2.2", trusted) == "198.51.100.7"
    assert client_key("10.1.1.1", None, trusted) == "10.1.1.1"
    assert client_key("10.1.1.1", "garbage", trusted) == "10.1.1.1"
    assert client_key("10.1.1.1", "10.2.2.2, 10.3.3.3", trusted) == "10.1.1.1"
    assert client_key("::1", "2001:db8::1", parse_networks("::1")) == "2001:db8::1"
    assert client_key(None, "1.1.1.1", trusted) == "unknown"


def test_invalid_trusted_proxy_fails_at_startup(tmp_path: Path) -> None:
    with pytest.raises(ValueError):
        Settings(temp_dir=tmp_path, trusted_proxies="not-an-ip")


def test_429_envelope_retry_after_and_exempt_health(tmp_path: Path) -> None:
    with make(tmp_path, rate_limit_requests=3, rate_limit_window_seconds=60) as c:
        for _ in range(3):
            assert c.get("/api/v1/tools").status_code == 200
        r = c.get("/api/v1/tools")
        assert r.status_code == 429
        assert r.headers["Retry-After"].isdigit() and 1 <= int(r.headers["Retry-After"]) <= 60
        err = r.json()["error"]
        assert err["code"] == "rate_limited"
        assert err["request_id"] and r.headers["X-Request-ID"] == err["request_id"]
        assert "nosniff" in r.headers["X-Content-Type-Options"]
        for _ in range(10):  # health and ready are never limited
            assert c.get("/api/v1/health").status_code == 200
            assert c.get("/api/v1/ready").status_code == 200


def test_write_requests_have_their_own_lower_budget(tmp_path: Path) -> None:
    with make(tmp_path, rate_limit_write_requests=2) as c:
        codes = [c.post("/api/v1/pdf/optimize").status_code for _ in range(4)]
        assert codes[2:] == [429, 429]
        assert 429 not in [c.get("/api/v1/tools").status_code for _ in range(5)]


def test_x_forwarded_for_cannot_dodge_the_limit(tmp_path: Path) -> None:
    with make(tmp_path, rate_limit_requests=2) as c:
        statuses = [
            c.get("/api/v1/tools", headers={"X-Forwarded-For": f"9.9.9.{i}"}).status_code
            for i in range(4)
        ]
        assert statuses == [200, 200, 429, 429]


def test_disabled_limiter_and_security_headers(tmp_path: Path) -> None:
    with make(tmp_path, rate_limit_enabled=False, rate_limit_requests=1) as c:
        for _ in range(5):
            r = c.get("/api/v1/tools")
            assert r.status_code == 200
        h = r.headers
        assert h["X-Content-Type-Options"] == "nosniff"
        assert h["X-Frame-Options"] == "DENY"
        assert h["Referrer-Policy"] == "no-referrer"
        assert "default-src 'none'" in h["Content-Security-Policy"]
        assert h["Cache-Control"] == "no-store"
        assert c.get("/docs").headers.get("Content-Security-Policy") is None
