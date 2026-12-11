"""Lossless structural PDF optimization using pypdf.

What it does: recompresses uncompressed content streams (Flate), merges identical objects and drops
unreferenced objects. What it does NOT do: it never recompresses or downsamples images, so files
whose size is dominated by images usually shrink little or not at all. Runs in an isolated
subprocess.
"""

import sys
from pathlib import Path

# Worker exit codes; the caller maps them to safe typed errors (exception text is never exposed).
EXIT_OK = 0
EXIT_ENCRYPTED = 10
EXIT_MALFORMED = 11
EXIT_TOO_MANY_PAGES = 12


def optimize_file(src: str, dst: str, max_pages: int, memory_mb: int) -> int:
    """Run in the worker process. Returns an exit code."""
    _apply_memory_limit(memory_mb)
    try:
        from pypdf import PdfReader, PdfWriter

        try:
            reader = PdfReader(src, strict=False)
        except Exception:
            # pypdf verifies the (empty) password while opening, and AES-encrypted files need the
            # optional `cryptography` package, so opening can fail. Report such files as encrypted.
            return EXIT_ENCRYPTED if _has_encrypt_entry(src) else EXIT_MALFORMED
        if reader.is_encrypted:
            return EXIT_ENCRYPTED
        if len(reader.pages) == 0:
            return EXIT_MALFORMED
        if len(reader.pages) > max_pages:
            return EXIT_TOO_MANY_PAGES
        writer = PdfWriter(clone_from=reader)
        for page in writer.pages:
            page.compress_content_streams()
        writer.compress_identical_objects(remove_duplicates=True, remove_unreferenced=True)
        with Path(dst).open("wb") as fh:
            writer.write(fh)
    except Exception:
        return EXIT_MALFORMED
    return EXIT_OK


def _has_encrypt_entry(path: str) -> bool:
    """True if the file's trailer area mentions /Encrypt (cheap check, no parsing)."""
    size = Path(path).stat().st_size
    with Path(path).open("rb") as fh:
        fh.seek(max(0, size - 8192))
        return b"/Encrypt" in fh.read()


def _apply_memory_limit(memory_mb: int) -> None:
    if not sys.platform.startswith("linux"):
        return
    import resource

    limit = memory_mb * 1024 * 1024
    resource.setrlimit(resource.RLIMIT_AS, (limit, limit))
