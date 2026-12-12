from app.core.attempts import AttemptTracker


class Clock:
    now = 100.0

    def __call__(self) -> float:
        return self.now


def test_client_window_expiry_and_retry_after() -> None:
    clock = Clock()
    t = AttemptTracker(2, 60, 10, 3600, clock)
    t.record_failure("a", "f1")
    assert t.client_retry_after("a") == 0
    t.record_failure("a", "f2")
    assert t.client_retry_after("a") == 60
    assert t.client_retry_after("b") == 0
    clock.now += 59
    assert t.client_retry_after("a") == 1
    clock.now += 1
    assert t.client_retry_after("a") == 0


def test_file_lock_spans_clients() -> None:
    t = AttemptTracker(100, 60, 3, 3600, Clock())
    for client in ("a", "b", "c"):
        t.record_failure(client, "same-file")
    assert t.file_retry_after("same-file") > 0
    assert t.file_retry_after("other-file") == 0


def test_tables_are_bounded(monkeypatch: object) -> None:
    import app.core.attempts as m

    m.MAX_KEYS = 50
    t = AttemptTracker(1, 60, 1, 60, Clock())
    for i in range(500):
        t.record_failure(f"c{i}", f"f{i}")
    assert len(t._client.hits) <= 50 and len(t._file.hits) <= 50
    m.MAX_KEYS = 10_000
