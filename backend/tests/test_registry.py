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
    assert [t.id for t in tools] == sorted(
        t.id for t in tools if t.category.value == "developer"
    ) + sorted(t.id for t in tools if t.category.value == "pdf")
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
