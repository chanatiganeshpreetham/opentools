"""Per-job isolated temporary storage with size caps and TTL cleanup.

Client filenames are never used as paths: files get random server-side names.
"""

import os
import secrets
import shutil
import time
from pathlib import Path

from app.core.errors import LimitExceededError, NotFoundError, ValidationError

_JOB_ID_LEN = 32  # hex chars from 16 random bytes


class JobStorage:
    def __init__(self, root: Path, retention_seconds: int) -> None:
        self.root = root
        self.retention_seconds = retention_seconds
        self.root.mkdir(parents=True, exist_ok=True)

    def _job_path(self, job_id: str) -> Path:
        if len(job_id) != _JOB_ID_LEN or any(c not in "0123456789abcdef" for c in job_id):
            raise NotFoundError("Job not found.")
        return self.root / job_id

    def create_job(self) -> str:
        job_id = secrets.token_hex(16)
        (self.root / job_id).mkdir(mode=0o700)
        return job_id

    def write_file(self, job_id: str, data: bytes, max_bytes: int, suffix: str = "") -> Path:
        """Write bytes to a random filename inside the job directory."""
        job = self._job_path(job_id)
        if not job.is_dir():
            raise NotFoundError("Job not found.")
        if len(data) > max_bytes:
            raise LimitExceededError("File exceeds the maximum allowed size.")
        if suffix and not (suffix.startswith(".") and suffix[1:].isalnum() and len(suffix) <= 10):
            raise ValidationError("Invalid file suffix.")
        path = job / (secrets.token_hex(8) + suffix)
        path.write_bytes(data)
        return path

    def job_dir(self, job_id: str) -> Path:
        job = self._job_path(job_id)
        if not job.is_dir():
            raise NotFoundError("Job not found.")
        return job

    def new_path(self, job_id: str, suffix: str = "") -> Path:
        """A random, not yet existing file name inside the job directory."""
        return self.job_dir(job_id) / (secrets.token_hex(8) + suffix)

    def write_secret(self, job_id: str, data: bytes) -> Path:
        """Write a secret (password, option file) to a random 0600 file inside the job directory."""
        path = self.new_path(job_id, ".key")
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as fh:
            fh.write(data)
        return path

    def delete_job(self, job_id: str) -> None:
        job = self._job_path(job_id)
        shutil.rmtree(job, ignore_errors=True)

    def sweep(self, now: float | None = None) -> int:
        """Delete job directories older than the retention period (also clears crashed jobs)."""
        cutoff = (now if now is not None else time.time()) - self.retention_seconds
        removed = 0
        for entry in self.root.iterdir():
            if not entry.is_dir() or entry.is_symlink():
                continue
            if entry.stat().st_mtime < cutoff:
                shutil.rmtree(entry, ignore_errors=True)
                removed += 1
        return removed

    def is_writable(self) -> bool:
        try:
            probe = self.root / f".probe-{secrets.token_hex(4)}"
            probe.write_bytes(b"")
            probe.unlink()
            return True
        except OSError:
            return False
