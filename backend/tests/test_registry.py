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
    order = ["developer", "image", "pdf"]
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
        "convert-image",
        "remove-image-metadata",
    }
    for t in tools:
        assert t.processing_mode.value == "browser"
        assert t.availability.value == "available"


def test_developer_tools_are_local_and_available() -> None:
    tools = [t for t in build_default_registry().list() if t.category.value == "developer"]
    assert {t.id for t in tools} == {
        "json-formatter",
        "json-to-csv",
        "csv-to-json",
        "base64",
        "url-encode",
        "uuid-generator",
        "hash-generator",
        "text-diff",
    }
    for t in tools:
        assert t.processing_mode.value == "browser"
        assert t.availability.value == "available"


def test_pdf_tools_registered() -> None:
    tools = build_default_registry().list()
    assert {t.id for t in tools if t.category.value == "pdf"} == {
        "merge-pdf",
        "split-pdf",
        "rotate-pdf",
        "reorder-pdf",
        "delete-pdf-pages",
        "pdf-to-images",
        "images-to-pdf",
        "optimize-pdf",
    }


def test_only_optimize_is_backend() -> None:
    backend = [
        t.id for t in build_default_registry().list() if t.processing_mode.value == "backend"
    ]
    assert backend == ["optimize-pdf"]
