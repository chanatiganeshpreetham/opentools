"""In-memory failed-password counters for unlock-pdf (client lockout and per-file lockout).

Keys are a client address and a SHA-256 fingerprint of the uploaded file. No password, hint or file
content is stored; tables are size-capped and entries expire. Counters live in this process only (a
restart or another worker starts from zero), so they slow guessing but cannot make it impossible.
"""

import math
import time
from collections import deque
from collections.abc import Callable

MAX_KEYS = 10_000


class _Window:
    def __init__(self, limit: int, window: float) -> None:
        self.limit = limit
        self.window = window
        self.hits: dict[str, deque[float]] = {}

    def _prune(self, key: str, now: float) -> deque[float]:
        q = self.hits.get(key)
        if q is None:
            return deque()
        while q and now - q[0] >= self.window:
            q.popleft()
        if not q:
            del self.hits[key]
            return deque()
        return q

    def retry_after(self, key: str, now: float) -> int:
        q = self._prune(key, now)
        if len(q) < self.limit:
            return 0
        return max(1, math.ceil(q[0] + self.window - now))

    def add(self, key: str, now: float) -> None:
        if len(self.hits) >= MAX_KEYS and key not in self.hits:
            for k in list(self.hits):
                self._prune(k, now)
            if len(self.hits) >= MAX_KEYS:  # still full: drop the oldest half instead of growing
                oldest = sorted(self.hits, key=lambda k: self.hits[k][-1])[: MAX_KEYS // 2]
                for k in oldest:
                    del self.hits[k]
        self.hits.setdefault(key, deque()).append(now)


class AttemptTracker:
    def __init__(
        self,
        client_failures: int,
        client_window: float,
        file_failures: int,
        file_window: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._clock = clock
        self._client = _Window(client_failures, client_window)
        self._file = _Window(file_failures, file_window)

    def client_retry_after(self, client: str) -> int:
        return self._client.retry_after(client, self._clock())

    def file_retry_after(self, fingerprint: str) -> int:
        return self._file.retry_after(fingerprint, self._clock())

    def record_failure(self, client: str, fingerprint: str) -> None:
        now = self._clock()
        self._client.add(client, now)
        self._file.add(fingerprint, now)
