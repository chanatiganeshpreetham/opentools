import pytest
from pydantic import ValidationError as PydanticValidationError

from app.core.errors import NotFoundError
from app.registry.models import Availability, Category, ProcessingMode, ToolDefinition
from app.registry.registry import ToolRegistry, build_default_registry


def make(tool_id: str = "x-tool") -> ToolDefinition:
    return ToolDefinition(
        id=tool_id,
        name="X",
        category=Category.PDF,
        description="d",
        input_formats=["a"],
        output_formats=["b"],
        processing_mode=ProcessingMode.BACKEND,
        privacy="p",
        availability=Availability.AVAILABLE,
    )


def test_duplicate_rejected() -> None:
    r = ToolRegistry()
    r.register(make())
    with pytest.raises(ValueError):
        r.register(make())


def test_get_missing() -> None:
    with pytest.raises(NotFoundError):
        ToolRegistry().get("nope")


@pytest.mark.parametrize("bad", ["Bad", "a_b", "-a", "a-", "a b", ""])
def test_id_pattern(bad: str) -> None:
    with pytest.raises(PydanticValidationError):
        make(bad)


def test_default_registry_sorted() -> None:
    tools = build_default_registry().list()
    order = ["data", "developer", "image", "pdf"]
    expected = [
        t.id for c in order for t in sorted(tools, key=lambda x: x.id) if t.category.value == c
    ]
    assert [t.id for t in tools] == expected


def test_image_tools_are_local_and_available() -> None:
    tools = [t for t in build_default_registry().list() if t.category.value == "image"]
    assert {t.id for t in tools} == {
        "compress-image",
        "resize-image",
        "crop-image",
        "watermark-image",
        "exif-viewer",
        "image-palette",
        "rotate-flip-image",
        "favicon-maker",
        "convert-image",
        "remove-image-metadata",
        "image-to-base64",
        "svg-to-png",
    }
    for t in tools:
        assert t.processing_mode.value == "browser"
        assert t.availability.value == "available"


def test_developer_tools_are_local_and_available() -> None:
    tools = [t for t in build_default_registry().list() if t.category.value == "developer"]
    assert {t.id for t in tools} == {
        "jwt-decoder",
        "qr-generator",
        "qr-reader",
        "data-format-converter",
        "timestamp-converter",
        "color-converter",
        "text-case-converter",
        "word-counter",
        "line-tools",
        "find-replace",
        "regex-tester",
        "json-formatter",
        "json-to-csv",
        "csv-to-json",
        "base64",
        "url-encode",
        "uuid-generator",
        "hmac-generator",
        "loan-calculator",
        "file-checksum",
        "unicode-inspector",
        "html-entities",
        "csv-statistics",
        "json-diff-patch",
        "json-path-query",
        "markdown-preview",
        "html-to-markdown",
        "date-calculator",
        "percentage-calculator",
        "unit-converter",
        "cron-explainer",
        "number-base-converter",
        "password-generator",
        "hash-generator",
        "text-diff",
        "timezone-converter",
        "bmi-calculator",
        "discount-calculator",
        "tip-calculator",
        "text-hex-binary",
        "morse-code",
        "caesar-cipher",
        "roman-numerals",
        "number-to-words",
        "slug-generator",
        "string-escape",
        "lorem-ipsum",
    }
    for t in tools:
        assert t.processing_mode.value == "browser"
        assert t.availability.value == "available"


def test_pdf_tools_registered() -> None:
    tools = build_default_registry().list()
    assert {t.id for t in tools if t.category.value == "pdf"} == {
        "merge-pdf",
        "pdf-metadata",
        "crop-pdf",
        "pdf-watermark",
        "split-pdf",
        "rotate-pdf",
        "reorder-pdf",
        "organize-pdf",
        "fill-pdf-form",
        "edit-pdf",
        "sign-pdf",
        "delete-pdf-pages",
        "pdf-to-images",
        "images-to-pdf",
        "optimize-pdf",
        "protect-pdf",
        "unlock-pdf",
        "pdf-extract-text",
        "pdf-page-numbers",
        "compare-pdfs",
        "markdown-to-pdf",
    }


def test_only_pdf_server_tools_are_backend() -> None:
    backend = [
        t.id for t in build_default_registry().list() if t.processing_mode.value == "backend"
    ]
    assert backend == ["optimize-pdf", "protect-pdf", "unlock-pdf"]


def test_keywords_are_lowercase_and_unique() -> None:
    for t in build_default_registry().list():
        assert all(k == k.lower() and k.strip() == k and k for k in t.keywords), t.id
        assert len(set(t.keywords)) == len(t.keywords), t.id


def test_generated_tools_json_is_in_sync() -> None:
    """The frontend reads frontend/src/generated/tools.json; it must match the registry."""
    from scripts.export_tools import DEFAULT_OUT, render

    assert DEFAULT_OUT.read_text(encoding="utf-8") == render()


def test_data_tools_registered_and_browser_only() -> None:
    tools = [t for t in build_default_registry().list() if t.category.value == "data"]
    assert {t.id for t in tools} == {
        "xlsx-to-csv",
        "csv-to-xlsx",
        "remove-duplicates",
        "merge-spreadsheets",
        "split-spreadsheet",
        "clean-spreadsheet",
        "sort-filter-spreadsheet",
        "compare-spreadsheets",
    }
    for t in tools:
        assert t.processing_mode.value == "browser"
        assert t.docs_ref == "docs/TOOLS_DATA.md"
