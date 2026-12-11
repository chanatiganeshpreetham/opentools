"""Run a function in a separate process with a hard timeout (the process is killed on expiry)."""

import multiprocessing as mp
from collections.abc import Callable
from typing import Any

from app.core.errors import JobTimeoutError


def run_isolated(func: Callable[..., int], args: tuple[Any, ...], timeout: float) -> int:
    """Return the function's integer exit code; raise JobTimeoutError if it exceeds ``timeout``.

    A negative/other non-zero code from a crashed or killed worker is returned as-is.
    """
    ctx = mp.get_context("spawn")
    proc = ctx.Process(target=_entry, args=(func, args))
    proc.start()
    proc.join(timeout)
    if proc.is_alive():
        proc.kill()
        proc.join()
        raise JobTimeoutError("Processing took too long and was stopped.")
    return proc.exitcode if proc.exitcode is not None else 1


def _entry(func: Callable[..., int], args: tuple[Any, ...]) -> None:
    raise SystemExit(func(*args))
