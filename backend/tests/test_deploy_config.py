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


ROOT = Path(__file__).resolve().parents[2]


def locations() -> dict[str, str]:
    """Every `location <matcher> {...}` body, keyed by matcher (no nested braces here)."""
    code = re.sub(r"(?m)#.*$", "", NGINX)  # comments mention "location" too
    found = {
        m.group(1).strip(): m.group(2)
        for m in re.finditer(r"location\s+([^{]+?)\s*\{([^}]*)\}", code)
    }
    assert found
    return found


def test_mjs_and_webmanifest_types_are_added_not_replaced() -> None:
    # A second `types` block ADDS to the stock mime.types; one block holds both extra types.
    m = re.search(r"^types\s*\{([^}]*)\}", NGINX, re.M)
    assert m
    entries = {tuple(x.split()) for x in re.findall(r"^\s*(\S+\s+\S+);", m.group(1), re.M)}
    assert ("application/javascript", "mjs") in entries  # module workers need a JavaScript type
    assert ("application/manifest+json", "webmanifest") in entries
    assert len(re.findall(r"^types\s*\{", NGINX, re.M)) == 1
    assert "include " not in NGINX.split("server {", 1)[0]  # no bare mime include


def test_gzip_works_behind_an_http10_proxy_and_covers_the_assets() -> None:
    assert directive(NGINX, "gzip") == "on"
    # The host proxy speaks HTTP/1.0 unless told otherwise; the default (1.1) skipped compression.
    assert directive(NGINX, "gzip_http_version") == "1.0"
    assert directive(NGINX, "gzip_proxied") == "any"
    assert directive(NGINX, "gzip_vary") == "on"
    assert int(directive(NGINX, "gzip_min_length")) >= 256
    types = set(re.search(r"gzip_types\s+([^;]+);", NGINX, re.S).group(1).split())  # type: ignore[union-attr]
    for t in (
        "text/css",
        "text/javascript",
        "application/javascript",
        "application/json",
        "application/manifest+json",
        "application/xml",
        "image/svg+xml",
        "application/wasm",
        "text/plain",
    ):
        assert t in types, t


def test_unknown_paths_are_real_404s_and_error_page_is_the_noindex_shell() -> None:
    spa = locations()["/"]
    assert directive(spa, "try_files") == "$uri $uri.html $uri/index.html =404"
    assert "/index.html" not in directive(spa, "try_files").replace("$uri/index.html", "")
    assert directive(NGINX, "error_page") == "404 /404.html"
    assert directive(NGINX, "absolute_redirect") == "off"
    assert re.search(r"rewrite\s+\^\(/\.\+\)/\$\s+\$1\s+permanent;", spa)  # relative 301


def test_caching_headers() -> None:
    locs = locations()
    assets = locs["/assets/"]
    assert 'Cache-Control "public, max-age=31536000, immutable"' in assets
    assert "expires" not in assets  # `expires` would add a second, duplicate Cache-Control header
    for matcher in ("/pdfjs/", "= /favicon.svg"):
        assert 'add_header Cache-Control "public, max-age=86400";' in locs[matcher], matcher
    assert 'Cache-Control "no-cache"' in locs["/"]


def test_every_location_that_adds_a_header_redeclares_the_security_headers() -> None:
    # nginx drops inherited add_header directives as soon as a location declares its own.
    checked = 0
    for matcher, body in locations().items():
        if "add_header" not in body:
            continue
        checked += 1
        for h in ("X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy"):
            assert re.search(rf'add_header\s+{h}\s+"[^"]+"\s+always;', body), (matcher, h)
    assert checked >= 4  # /assets/, /pdfjs/, /favicon.svg and the SPA location
    # HTML (the SPA location, which also serves 404.html) carries the full set, same CSP as server.
    csps = set(re.findall(r'add_header\s+Content-Security-Policy\s+"([^"]+)"\s+always;', NGINX))
    assert len(csps) == 1
    assert (
        'add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;'
        in locations()["/"]
    )


def test_compose_limits_log_rotation_and_site_url_build_arg() -> None:
    for name in ("docker-compose.prod.yml", "docker-compose.yml"):
        text = (ROOT / name).read_text(encoding="utf-8")
        assert re.search(r"x-logging:\s*&default-logging\s+driver:\s*json-file", text), name
        assert 'max-size: "10m"' in text and 'max-file: "3"' in text, name
        backend, web = text.split("\n  web:\n")
        backend = backend.split("\n  backend:\n")[1]
        for service, body, mem, pids in ((("backend"), backend, 1536, 128), ("web", web, 320, 64)):
            assert f"mem_limit: {mem}m" in body, (name, service)
            assert f"memswap_limit: {mem}m" in body, (name, service)  # equal to mem_limit: no swap
            assert f"pids_limit: {pids}" in body, (name, service)
            assert re.search(r"^\s+cpus: \d+(\.\d+)?$", body, re.M), (name, service)
            assert "logging: *default-logging" in body, (name, service)
            assert "read_only: true" in body and "cap_drop: [ALL]" in body, (name, service)
            assert "no-new-privileges:true" in body, (name, service)
        # the backend tmpfs (512m) plus a 50 MB PDF job must fit in mem_limit
        assert "/jobs:size=512m" in backend
        assert "SITE_URL: ${SITE_URL:-}" in web, name  # sitemap origin reaches the image build
        assert "/tmp:size=192m" in web, name  # bounded upload buffer


def test_dockerfile_takes_site_url_before_the_build() -> None:
    text = (ROOT / "frontend" / "Dockerfile").read_text(encoding="utf-8")
    assert text.index("ARG SITE_URL") < text.index("RUN npm run build:image")
    assert "ENV SITE_URL=$SITE_URL" in text


def test_deploy_script_derives_site_url_from_the_domain() -> None:
    text = (ROOT / "deploy.sh").read_text(encoding="utf-8")
    assert 'export SITE_URL="${SITE_URL:-https://${DEPLOY_DOMAIN}}"' in text
    assert "SITE_URL|" in text  # readable from .deploy.env too


def test_host_proxy_template_speaks_http11_to_the_container() -> None:
    text = (ROOT / "deploy" / "host-nginx.opentools.conf.example").read_text(encoding="utf-8")
    assert re.search(r"^\s*proxy_http_version 1\.1;", text, re.M)
    assert re.search(r'^\s*proxy_set_header Connection "";', text, re.M)


def test_security_headers_present_on_server_level_and_spa_location() -> None:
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
        NGINX.count("add_header Content-Security-Policy") == 2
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
