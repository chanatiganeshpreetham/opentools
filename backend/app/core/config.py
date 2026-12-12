"""Environment-driven configuration. No secrets or API keys are required."""

from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="OPENTOOLS_", env_file=".env", extra="ignore")

    env: str = "development"
    log_level: str = "INFO"
    allowed_origins: str = "http://localhost:5173"
    temp_dir: Path = Path("/tmp/opentools-jobs")  # noqa: S108
    retention_minutes: int = Field(default=30, ge=1)
    cleanup_interval_seconds: int = Field(default=300, ge=1)
    max_upload_mb: int = Field(default=50, ge=1)
    max_files_per_job: int = Field(default=20, ge=1)
    job_timeout_seconds: int = Field(default=120, ge=1)
    max_concurrent_jobs: int = Field(default=2, ge=1)
    max_jobs_per_client: int = Field(
        default=1, ge=1
    )  # simultaneous server-side jobs per client address
    max_pdf_pages: int = Field(default=1000, ge=1)
    job_memory_mb: int = Field(default=1024, ge=64)  # enforced on Linux only (RLIMIT_AS)
    rate_limit_enabled: bool = True
    rate_limit_requests: int = Field(default=120, ge=1)  # reads per client per window
    rate_limit_write_requests: int = Field(
        default=20, ge=1
    )  # POST/DELETE (uploads, jobs) per window
    rate_limit_window_seconds: int = Field(default=60, ge=1)
    # Password tools (protect-pdf, unlock-pdf): own, much stricter bucket (both endpoints combined).
    rate_limit_password_requests: int = Field(default=6, ge=1)
    rate_limit_password_window_seconds: int = Field(default=60, ge=1)
    # Unlock lockout after wrong or missing passwords: per client address, and per file fingerprint.
    lockout_client_failures: int = Field(default=5, ge=1)
    lockout_client_window_seconds: int = Field(default=900, ge=1)
    lockout_file_failures: int = Field(default=10, ge=1)
    lockout_file_window_seconds: int = Field(default=3600, ge=1)
    qpdf_path: str = "qpdf"  # executable used by protect-pdf and unlock-pdf
    # Comma-separated IPs/CIDRs of proxies whose X-Forwarded-For may be believed. Empty = never.
    # Default: loopback and private ranges (the Nginx container on the Compose network). If the
    # backend port is published to untrusted networks, set this to "".
    trusted_proxies: str = "127.0.0.0/8,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,::1/128,fc00::/7"

    @field_validator("trusted_proxies")
    @classmethod
    def _valid_proxies(cls, v: str) -> str:
        from app.core.ratelimit import parse_networks

        parse_networks(v)  # raises ValueError -> startup failure instead of a silently ignored typo
        return v

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
