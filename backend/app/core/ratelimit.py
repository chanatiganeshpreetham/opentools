"""In-process per-client rate limiting for /api, with explicit trusted-proxy handling.

Fixed window counters per client address. No dependency, no persistence: counters live in
this process only, so with several workers the effective limit is per worker, and a restart
resets them. Nginx's own limit_req is the first line of defence; this is the second, and the
only one when the backend is exposed directly.
"""

import ipaddress
import math
import time
from collections.abc import Callable

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.errors import ErrorBody, ErrorResponse

Network = ipaddress.IPv4Network | ipaddress.IPv6Network
Address = ipaddress.IPv4Address | ipaddress.IPv6Address

MAX_TRACKED_CLIENTS = 10_000
EXEMPT_PATHS = frozenset({"/api/v1/health", "/api/v1/ready"})
# Endpoints that take a password: their own, much smaller write budget (both paths share it).
PASSWORD_PATHS = frozenset({"/api/v1/tools/protect-pdf", "/api/v1/tools/unlock-pdf"})


def parse_networks(text: str) -> list[Network]:
    """Parse comma-separated IPs/CIDRs. Raises ValueError on an invalid entry (fail at startup)."""
    return [ipaddress.ip_network(p.strip(), strict=False) for p in text.split(",") if p.strip()]


def _parse_ip(text: str) -> Address | None:
    try:
        return ipaddress.ip_address(text.strip().strip("[]"))
    except ValueError:
        return None


def client_key(peer: str | None, forwarded_for: str | None, trusted: list[Network]) -> str:
    """Return the address to rate-limit.

    X-Forwarded-For is honoured only when the direct peer is a configured trusted proxy. The
    list is then read from the right, skipping further trusted proxies, so entries a client
    prepends itself are never believed.
    """
    peer_ip = _parse_ip(peer or "")
    if peer_ip is None:
        return "unknown"
    if not trusted or not any(peer_ip in n for n in trusted) or not forwarded_for:
        return str(peer_ip)
    for part in reversed(forwarded_for.split(",")):
        ip = _parse_ip(part)
        if ip is None:
            return str(peer_ip)  # malformed header: do not guess
        if not any(ip in n for n in trusted):
            return str(ip)
    return str(peer_ip)


class RateLimiter:
    """Fixed-window counter keyed by (client, bucket). Synchronous, hence atomic per event loop."""

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._hits: dict[tuple[str, str], tuple[float, int]] = {}

    def check(self, key: str, bucket: str, limit: int, window: float) -> tuple[bool, int]:
        """Count one request. Returns (allowed, retry_after_seconds)."""
        now = self._clock()
        if len(self._hits) >= MAX_TRACKED_CLIENTS:
            self._purge(now, window)
        start, count = self._hits.get((key, bucket), (now, 0))
        if now - start >= window:
            start, count = now, 0
        if count >= limit:
            return False, max(1, math.ceil(start + window - now))
        self._hits[(key, bucket)] = (start, count + 1)
        return True, 0

    def _purge(self, now: float, window: float) -> None:
        self._hits = {k: v for k, v in self._hits.items() if now - v[0] < window}
        if (
            len(self._hits) >= MAX_TRACKED_CLIENTS
        ):  # still full: drop the oldest half rather than grow
            keep = sorted(self._hits.items(), key=lambda kv: kv[1][0], reverse=True)
            self._hits = dict(keep[: MAX_TRACKED_CLIENTS // 2])


class RateLimitMiddleware:
    def __init__(
        self,
        app: ASGIApp,
        *,
        enabled: bool,
        requests: int,
        write_requests: int,
        window_seconds: int,
        password_requests: int = 6,
        password_window_seconds: int = 60,
        trusted_proxies: list[Network],
        limiter: RateLimiter | None = None,
    ) -> None:
        self.app = app
        self.enabled = enabled
        self.requests = requests
        self.write_requests = write_requests
        self.window = float(window_seconds)
        self.password_requests = password_requests
        self.password_window = float(password_window_seconds)
        self.trusted = trusted_proxies
        self.limiter = limiter or RateLimiter()

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        path = scope.get("path", "")
        if (
            scope["type"] != "http"
            or not self.enabled
            or not path.startswith("/api/")
            or path in EXEMPT_PATHS
            or scope.get("method") == "OPTIONS"
        ):
            await self.app(scope, receive, send)
            return
        headers = {k.lower(): v for k, v in scope.get("headers", [])}
        peer = (scope.get("client") or (None, 0))[0]
        xff = headers.get(b"x-forwarded-for", b"").decode("latin-1")
        key = client_key(peer, xff, self.trusted)
        write = scope.get("method") not in ("GET", "HEAD")
        bucket, limit = ("write", self.write_requests) if write else ("read", self.requests)
        allowed, retry = True, 0
        if write and path in PASSWORD_PATHS:
            allowed, retry = self.limiter.check(
                key, "password", self.password_requests, self.password_window
            )
        if allowed:
            allowed, retry = self.limiter.check(key, bucket, limit, self.window)
        if allowed:
            await self.app(scope, receive, send)
            return
        rid = scope.get("state", {}).get("request_id")
        body = ErrorResponse(
            error=ErrorBody(
                code="rate_limited",
                message=f"Too many requests. Try again in {retry} seconds.",
                request_id=rid,
            )
        )
        response = JSONResponse(
            status_code=429, content=body.model_dump(), headers={"Retry-After": str(retry)}
        )
        await response(scope, receive, send)
