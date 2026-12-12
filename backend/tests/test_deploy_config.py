"""Parse the shipped Nginx config and check the settings that the backend limits depend on."""

import re
from pathlib import Path

from app.core.config import Settings

NGINX = (Path(__file__).resolve().parents[2] / "frontend" / "nginx" / "nginx.conf").read_text(
    encoding="utf-8"
)


def block(name: str) -> str:
    """Return the body of `location <name> {...}` (no nested braces in this config)."""
    m = re.search(r"location\s+" + re.escape(name) + r"\s*\{([^}]*)\}", NGINX)
    assert m, name
    return m.group(1)


def directive(text: str, name: str) -> str:
    m = re.search(r"^\s*" + name + r"\s+([^;]+);", text, re.M)
    assert m, name
    return m.group(1).strip()


def seconds(v: str) -> int:
    return int(v.rstrip("s"))


def test_body_size_covers_upload_limit_and_timeouts_exceed_job_timeout() -> None:
    s = Settings()
    size = directive(NGINX, "client_max_body_size")
    assert size.endswith("m")
    assert int(size[:-1]) >= s.max_upload_mb + 2
    api = block("/api/")
    assert seconds(directive(api, "proxy_read_timeout")) > s.job_timeout_seconds
    assert seconds(directive(NGINX, "client_header_timeout")) <= 30
    assert seconds(directive(NGINX, "client_body_timeout")) <= 120


def test_api_is_rate_limited_but_health_is_not() -> None:
    assert re.search(r"limit_req_zone\s+\$binary_remote_addr\s+zone=api:\d+m\s+rate=\d+r/s;", NGINX)
    assert directive(NGINX, "limit_req_status") == "429"
    assert directive(block("/api/"), "limit_req").startswith("zone=api")
    assert "limit_req" not in block("= /api/v1/health")


def test_forwarded_for_is_overwritten_not_appended() -> None:
    api = block("/api/")
    assert "X-Forwarded-For $remote_addr" in api
    assert "$proxy_add_x_forwarded_for" not in NGINX


def test_real_client_address_is_trusted_only_from_private_peers() -> None:
    trusted = re.findall(r"set_real_ip_from\s+([0-9./]+);", NGINX)
    assert trusted, "behind the host proxy every visitor would share one rate-limit bucket"
    assert set(trusted) <= {"10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.1"}
    assert directive(NGINX, "real_ip_header") == "X-Forwarded-For"
    assert directive(NGINX, "real_ip_recursive") == "off"


def test_mjs_is_served_as_javascript_so_module_workers_load() -> None:
    assert re.search(r"types\s*\{\s*application/javascript\s+mjs;\s*\}", NGINX)


def test_security_headers_present_on_every_content_location() -> None:
    for text in (NGINX.split("location", 1)[0], block("/")):
        for h in ("X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy"):
            assert re.search(rf'add_header\s+{h}\s+"[^"]+"\s+always;', text), h
    assert "server_tokens off;" in NGINX


def test_csp_is_strict() -> None:
    csp = re.search(r'Content-Security-Policy\s+"([^"]+)"', NGINX)
    assert csp
    policy = csp.group(1)
    assert "script-src 'self' 'wasm-unsafe-eval';" in policy
    scripts = policy.split("script-src", 1)[1].split(";", 1)[0]
    assert "unsafe-inline" not in scripts and "unsafe-eval" not in scripts.replace(
        "wasm-unsafe-eval", ""
    )
    for must in (
        "default-src 'self'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
    ):
        assert must in policy
    assert "http:" not in policy and "*" not in policy
    assert (
        NGINX.count("Content-Security-Policy") == 2
    )  # server level + the SPA location that re-declares headers


def test_default_trusted_proxies_are_private_ranges_only() -> None:
    from app.core.ratelimit import parse_networks

    nets = parse_networks(Settings().trusted_proxies)
    assert nets and all(n.is_private or n.is_loopback for n in nets)


def test_env_example_lists_exactly_the_variables_the_code_reads() -> None:
    text = (Path(__file__).resolve().parents[2] / ".env.example").read_text(encoding="utf-8")
    documented = set(re.findall(r"^OPENTOOLS_([A-Z_]+)=", text, re.M))
    read = {name.upper() for name in Settings.model_fields}
    assert documented == read, documented ^ read
