"""PDF optimization service: validate -> process (isolated) -> cleanup. No HTTP concerns."""

from dataclasses import dataclass
from pathlib import Path

from app.core.config import Settings
from app.core.errors import (
    EncryptedPdfError,
    LimitExceededError,
    ProcessingError,
)
from app.storage.jobs import JobStorage
from app.tools.pdf import optimize
from app.tools.runner import run_isolated
from app.validation.files import validate_upload


@dataclass(frozen=True)
class OptimizeResult:
    data: bytes
    original_size: int
    optimized_size: int
    reduced: bool


class PdfOptimizeService:
    def __init__(self, settings: Settings, storage: JobStorage) -> None:
        self.settings = settings
        self.storage = storage

    def process(self, data: bytes, declared_mime: str | None) -> OptimizeResult:
        validate_upload(
            filename=None,
            declared_mime=declared_mime,
            data=data,
            allowed=["pdf"],
            max_bytes=self.settings.max_upload_bytes,
        )
        job = self.storage.create_job()
        try:
            src = self.storage.write_file(job, data, self.settings.max_upload_bytes, suffix=".pdf")
            dst = Path(src).with_name("optimized.pdf")
            code = run_isolated(
                optimize.optimize_file,
                (str(src), str(dst), self.settings.max_pdf_pages, self.settings.job_memory_mb),
                timeout=self.settings.job_timeout_seconds,
            )
            if code == optimize.EXIT_ENCRYPTED:
                raise EncryptedPdfError(
                    "This PDF is password-protected. Use Unlock PDF to remove the password first, "
                    "then try again."
                )
            if code == optimize.EXIT_TOO_MANY_PAGES:
                raise LimitExceededError(f"PDF has more than {self.settings.max_pdf_pages} pages.")
            if code != optimize.EXIT_OK or not dst.exists():
                raise ProcessingError("The PDF could not be processed. It may be damaged.")
            out = dst.read_bytes()
        finally:
            self.storage.delete_job(job)
        if len(out) >= len(data):
            # Honest result: never return a bigger file than the one uploaded.
            return OptimizeResult(data, len(data), len(data), reduced=False)
        return OptimizeResult(out, len(data), len(out), reduced=True)
