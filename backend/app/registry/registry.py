"""Authoritative tool registry. Tools are registered statically; nothing is imported dynamically."""

from app.core.errors import NotFoundError
from app.registry.models import (
    Availability,
    Category,
    ProcessingMode,
    ToolDefinition,
    ToolLimits,
)


class ToolRegistry:
    def __init__(self) -> None:
        self._tools: dict[str, ToolDefinition] = {}

    def register(self, tool: ToolDefinition) -> None:
        if tool.id in self._tools:
            raise ValueError(f"duplicate tool id: {tool.id}")
        self._tools[tool.id] = tool

    def list(self) -> list[ToolDefinition]:
        return sorted(self._tools.values(), key=lambda t: (t.category.value, t.id))

    def get(self, tool_id: str) -> ToolDefinition:
        try:
            return self._tools[tool_id]
        except KeyError:
            raise NotFoundError("Tool not found.") from None


_LOCAL = "Runs entirely in your browser. Your files are not uploaded."
_PDF_LIMIT = ToolLimits(
    max_file_mb=100,
    max_files=None,
    notes="Limits depend on your device memory; very large files may fail in the browser.",
)


def _pdf_tool(
    tool_id: str,
    name: str,
    description: str,
    *,
    multi_file: bool = False,
    inputs: list[str] | None = None,
    outputs: list[str] | None = None,
) -> ToolDefinition:
    return ToolDefinition(
        id=tool_id,
        name=name,
        category=Category.PDF,
        description=description,
        input_formats=inputs or ["application/pdf"],
        output_formats=outputs or ["application/pdf"],
        processing_mode=ProcessingMode.BROWSER,
        limits=_PDF_LIMIT,
        multi_file=multi_file,
        privacy=_LOCAL,
        availability=Availability.AVAILABLE,
        docs_ref="docs/TOOLS_PDF.md",
    )


_IMAGE_LIMIT = ToolLimits(
    max_file_mb=100,
    max_files=50,
    notes="Up to 100 megapixels per image. Limits depend on your device memory.",
)
_IMAGES = ["image/jpeg", "image/png", "image/webp", "image/gif"]


def _image_tool(
    tool_id: str,
    name: str,
    description: str,
    *,
    multi_file: bool = True,
    inputs: list[str] | None = None,
    outputs: list[str] | None = None,
) -> ToolDefinition:
    return ToolDefinition(
        id=tool_id,
        name=name,
        category=Category.IMAGE,
        description=description,
        input_formats=inputs or _IMAGES,
        output_formats=outputs or ["image/jpeg", "image/png", "image/webp"],
        processing_mode=ProcessingMode.BROWSER,
        limits=_IMAGE_LIMIT,
        multi_file=multi_file,
        privacy=_LOCAL,
        availability=Availability.AVAILABLE,
        docs_ref="docs/TOOLS_IMAGES.md",
    )


def build_default_registry() -> ToolRegistry:
    registry = ToolRegistry()
    registry.register(
        ToolDefinition(
            id="json-formatter",
            name="JSON Formatter & Validator",
            category=Category.DEVELOPER,
            description="Format and validate JSON text.",
            input_formats=["text/json"],
            output_formats=["text/json"],
            processing_mode=ProcessingMode.BROWSER,
            privacy="Runs entirely in your browser. Nothing is uploaded.",
            availability=Availability.PLANNED,
            docs_ref="docs/ROADMAP.md#phase-4--developer-utilities",
        )
    )
    registry.register(
        _pdf_tool(
            "merge-pdf",
            "Merge PDF",
            "Combine several PDFs into one, in the order you choose.",
            multi_file=True,
        )
    )
    registry.register(
        _pdf_tool(
            "split-pdf",
            "Split PDF",
            "Extract page ranges (for example 1-3, 5, 8-10) into separate PDFs.",
            outputs=["application/pdf", "application/zip"],
        )
    )
    registry.register(
        _pdf_tool(
            "rotate-pdf", "Rotate PDF", "Rotate all or selected pages by 90, 180 or 270 degrees."
        )
    )
    registry.register(_pdf_tool("reorder-pdf", "Reorder PDF pages", "Set a new page order."))
    registry.register(
        _pdf_tool("delete-pdf-pages", "Delete PDF pages", "Remove selected pages from a PDF.")
    )
    registry.register(
        _pdf_tool(
            "pdf-to-images",
            "PDF to images",
            "Render PDF pages as PNG or JPEG images.",
            outputs=["image/png", "image/jpeg", "application/zip"],
        )
    )
    registry.register(
        _pdf_tool(
            "images-to-pdf",
            "Images to PDF",
            "Combine JPEG, PNG or WebP images into one PDF.",
            multi_file=True,
            inputs=["image/jpeg", "image/png", "image/webp"],
        )
    )
    registry.register(
        _image_tool("compress-image", "Compress images", "Make JPEG, PNG or WebP images smaller.")
    )
    registry.register(
        _image_tool("resize-image", "Resize images", "Change image size by pixels or percentage.")
    )
    registry.register(
        _image_tool("crop-image", "Crop image", "Cut an image to a chosen area.", multi_file=False)
    )
    registry.register(
        _image_tool("convert-image", "Convert image format", "Convert between JPEG, PNG and WebP.")
    )
    registry.register(
        _image_tool(
            "remove-image-metadata",
            "Remove image metadata",
            "Strip EXIF, GPS location and other hidden data without re-encoding.",
            inputs=["image/jpeg", "image/png", "image/webp"],
            outputs=["image/jpeg", "image/png", "image/webp"],
        )
    )
    registry.register(
        ToolDefinition(
            id="optimize-pdf",
            name="Optimize PDF (lossless)",
            category=Category.PDF,
            description=(
                "Structural optimization: recompresses content streams and removes duplicate or "
                "unused objects. Images are never recompressed, so image-heavy PDFs may not shrink."
            ),
            input_formats=["application/pdf"],
            output_formats=["application/pdf"],
            processing_mode=ProcessingMode.BACKEND,
            limits=ToolLimits(
                max_file_mb=50, max_files=1, notes="Up to 1000 pages. Encrypted PDFs are rejected."
            ),
            privacy=(
                "The file is uploaded to the server, processed in an isolated process and deleted "
                "immediately afterwards (at the latest within the retention period, "
                "30 minutes by default). "
                "Nothing is sent to third-party services."
            ),
            availability=Availability.AVAILABLE,
            docs_ref="docs/TOOLS_PDF.md",
        )
    )
    return registry
