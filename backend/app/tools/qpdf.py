"""Run the qpdf binary: argument list only (no shell), no stdin, minimal environment, hard timeout.

qpdf's output (stdout/stderr) is for internal classification only. It is never logged, never put
in an exception message and never returned to a client, because it can contain file names and
other details. Secrets are never arguments: callers pass them through 0600 files in the job
directory.
"""

import contextlib
import os
import subprocess
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path

from app.core.errors import JobTimeoutError, ToolUnavailableError


@dataclass(frozen=True)
class QpdfResult:
    code: int
    stdout: str = field(repr=False)
    stderr: str = field(repr=False)


class Qpdf:
    def __init__(
        self,
        executable: str,
        cwd: Path,
        timeout: float,
        memory_mb: int,
        max_output_bytes: int,
    ) -> None:
        self.executable = executable
        self.cwd = cwd
        self.deadline = time.monotonic() + timeout
        self.memory_mb = memory_mb
        self.max_output_bytes = max_output_bytes
        self.timeout = timeout

    def run(self, args: list[str]) -> QpdfResult:
        remaining = self.deadline - time.monotonic()
        if remaining <= 0:
            raise JobTimeoutError("Processing took too long and was stopped.")
        env = {"PATH": os.environ.get("PATH", ""), "LC_ALL": "C.UTF-8"}
        if sys.platform == "win32":
            env["SYSTEMROOT"] = os.environ.get("SYSTEMROOT", "")
        try:
            proc = subprocess.run(  # noqa: S603  (argument list, shell=False, no secrets in args)
                [self.executable, *args],
                stdin=subprocess.DEVNULL,
                capture_output=True,
                cwd=self.cwd,
                env=env,
                timeout=remaining,
                check=False,
                preexec_fn=self._limits if sys.platform.startswith("linux") else None,  # noqa: PLW1509
            )
        except subprocess.TimeoutExpired:
            raise JobTimeoutError("Processing took too long and was stopped.") from None
        except OSError:
            raise ToolUnavailableError(
                "This tool is temporarily unavailable on this server."
            ) from None
        return QpdfResult(
            proc.returncode,
            proc.stdout.decode("utf-8", "replace"),
            proc.stderr.decode("utf-8", "replace").lower(),
        )

    def _limits(self) -> None:  # runs in the child between fork and exec (Linux)
        if not sys.platform.startswith("linux"):
            return
        import resource

        mem = self.memory_mb * 1024 * 1024
        resource.setrlimit(resource.RLIMIT_AS, (mem, mem))
        cpu = int(self.timeout) + 5
        resource.setrlimit(resource.RLIMIT_CPU, (cpu, cpu))
        fsz = self.max_output_bytes
        resource.setrlimit(resource.RLIMIT_FSIZE, (fsz, fsz))


def shred(path: Path) -> None:
    """Overwrite a secret file with zeros, then delete it (best effort; never raises)."""
    try:
        size = path.stat().st_size
        with path.open("r+b") as fh:
            fh.write(b"\0" * size)
            fh.flush()
            os.fsync(fh.fileno())
    except OSError:
        pass
    with contextlib.suppress(OSError):
        path.unlink()
