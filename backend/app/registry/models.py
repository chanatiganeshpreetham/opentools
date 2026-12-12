from enum import StrEnum

from pydantic import BaseModel, Field


class ProcessingMode(StrEnum):
    BROWSER = "browser"
    BACKEND = "backend"
    HYBRID = "hybrid"


class Availability(StrEnum):
    AVAILABLE = "available"
    PLANNED = "planned"


class Category(StrEnum):
    PDF = "pdf"
    IMAGE = "image"
    DEVELOPER = "developer"
    DATA = "data"
    BUSINESS = "business"


class ToolLimits(BaseModel):
    max_file_mb: int | None = Field(default=None, ge=1)
    max_files: int | None = Field(default=None, ge=1)
    notes: str = ""


class ToolDefinition(BaseModel):
    id: str = Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")
    name: str
    category: Category
    description: str
    input_formats: list[str]
    output_formats: list[str]
    processing_mode: ProcessingMode
    limits: ToolLimits = ToolLimits()
    multi_file: bool = False
    privacy: str
    availability: Availability
    docs_ref: str | None = None
    keywords: list[str] = []
