import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_defaults() -> None:
    s = Settings()
    assert s.retention_minutes == 30
    assert s.max_upload_bytes == 50 * 1024 * 1024


def test_env_override(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENTOOLS_RETENTION_MINUTES", "5")
    monkeypatch.setenv("OPENTOOLS_ALLOWED_ORIGINS", "http://a, http://b")
    s = Settings()
    assert s.retention_minutes == 5 and s.origins == ["http://a", "http://b"]


def test_invalid_retention(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENTOOLS_RETENTION_MINUTES", "0")
    with pytest.raises(ValidationError):
        Settings()
