"""Environment-driven configuration. No secrets or API keys are required."""

from functools import lru_cache
from pathlib import Path

from pydantic import Field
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
    max_pdf_pages: int = Field(default=1000, ge=1)
    job_memory_mb: int = Field(default=1024, ge=64)  # enforced on Linux only (RLIMIT_AS)

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
