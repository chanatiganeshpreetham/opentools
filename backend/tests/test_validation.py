import pytest

from app.core.errors import LimitExceededError, UnsupportedFormatError, ValidationError
from app.validation.files import extension_of, validate_upload

PDF = b"%PDF-1.7\n..."
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 8


def ok(name: str = "a.pdf", mime: str | None = "application/pdf", data: bytes = PDF) -> str:
    return validate_upload(
        filename=name, declared_mime=mime, data=data, allowed=["pdf"], max_bytes=100
    )


def test_valid_pdf() -> None:
    assert ok() == "pdf"


def test_mime_params_and_case() -> None:
    assert ok("A.PDF", "Application/PDF; charset=x") == "pdf"


def test_empty() -> None:
    with pytest.raises(ValidationError):
        ok(data=b"")


def test_oversize() -> None:
    with pytest.raises(LimitExceededError):
        ok(data=PDF + b"x" * 200)


def test_wrong_extension() -> None:
    with pytest.raises(UnsupportedFormatError):
        ok("a.png")


def test_spoofed_mime() -> None:
    with pytest.raises(UnsupportedFormatError):
        ok(mime="image/png")


def test_missing_mime() -> None:
    with pytest.raises(UnsupportedFormatError):
        ok(mime=None)


def test_bad_magic_bytes() -> None:
    with pytest.raises(UnsupportedFormatError):
        ok(data=b"MZ\x90\x00not a pdf")


def test_multiple_kinds() -> None:
    kind = validate_upload(
        filename="p.png", declared_mime="image/png", data=PNG, allowed=["pdf", "png"], max_bytes=100
    )
    assert kind == "png"


def test_unknown_kind_is_programming_error() -> None:
    with pytest.raises(ValueError):
        validate_upload(
            filename="a.x", declared_mime="x/y", data=b"a", allowed=["zzz"], max_bytes=9
        )


@pytest.mark.parametrize(
    ("name", "ext"),
    [
        ("report.final.PDF", ".pdf"),
        ("../../etc/passwd", ""),
        ("C:\\dir\\file.Pdf", ".pdf"),
        ("résumé 文档.pdf", ".pdf"),
        (".pdf", ""),
        ("noext", ""),
    ],
)
def test_extension_of(name: str, ext: str) -> None:
    assert extension_of(name) == ext


def test_null_byte_filename() -> None:
    with pytest.raises(ValidationError):
        extension_of("a.pdf\x00.png")


def test_unicode_filename_valid() -> None:
    assert ok("文档 ✓.pdf") == "pdf"
