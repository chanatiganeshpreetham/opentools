"""Library-only upload validation (size, extension, declared MIME, magic bytes).

No upload route exists in Phase 1; tools will call this in later phases.
"""

from dataclasses import dataclass

from app.core.errors import LimitExceededError, UnsupportedFormatError, ValidationError


@dataclass(frozen=True)
class FileKind:
    extensions: frozenset[str]
    mime_types: frozenset[str]
    signatures: tuple[bytes, ...]


KINDS: dict[str, FileKind] = {
    "pdf": FileKind(frozenset({".pdf"}), frozenset({"application/pdf"}), (b"%PDF-",)),
    "png": FileKind(frozenset({".png"}), frozenset({"image/png"}), (b"\x89PNG\r\n\x1a\n",)),
    "jpeg": FileKind(frozenset({".jpg", ".jpeg"}), frozenset({"image/jpeg"}), (b"\xff\xd8\xff",)),
    "gif": FileKind(frozenset({".gif"}), frozenset({"image/gif"}), (b"GIF87a", b"GIF89a")),
}


def extension_of(filename: str) -> str:
    # Only the final suffix of the base name is considered; the name is never used as a path.
    base = filename.replace("\\", "/").rsplit("/", 1)[-1]
    if "\x00" in base:
        raise ValidationError("Invalid filename.")
    return ("." + base.rsplit(".", 1)[1].lower()) if "." in base.strip(".") else ""


def validate_upload(
    *,
    filename: str | None,
    declared_mime: str | None,
    data: bytes,
    allowed: list[str],
    max_bytes: int,
) -> str:
    """Return the matched kind name, or raise a typed error.

    ``filename=None`` skips the extension check (raw-body uploads carry no trustworthy name).
    """
    if len(data) == 0:
        raise ValidationError("The file is empty.")
    if len(data) > max_bytes:
        raise LimitExceededError("File exceeds the maximum allowed size.")
    ext = extension_of(filename) if filename is not None else None
    mime = (declared_mime or "").split(";")[0].strip().lower()
    for name in allowed:
        kind = KINDS.get(name)
        if kind is None:
            raise ValueError(f"unknown kind: {name}")
        if (ext is None or ext in kind.extensions) and mime in kind.mime_types:
            if any(data.startswith(sig) for sig in kind.signatures):
                return name
            raise UnsupportedFormatError("File content does not match its type.")
    raise UnsupportedFormatError("Unsupported file type.")
