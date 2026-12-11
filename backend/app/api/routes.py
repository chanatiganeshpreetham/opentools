from typing import Annotated

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.core.errors import ErrorResponse
from app.registry.models import ToolDefinition
from app.registry.registry import ToolRegistry
from app.storage.jobs import JobStorage

router = APIRouter(prefix="/api/v1", responses={"4XX": {"model": ErrorResponse}})


class HealthResponse(BaseModel):
    status: str


class ReadyResponse(BaseModel):
    status: str
    checks: dict[str, bool]


def get_registry(request: Request) -> ToolRegistry:
    registry: ToolRegistry = request.app.state.registry
    return registry


def get_storage(request: Request) -> JobStorage:
    storage: JobStorage = request.app.state.storage
    return storage


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok")


@router.get("/ready", response_model=ReadyResponse)
def ready(storage: Annotated[JobStorage, Depends(get_storage)]) -> JSONResponse:
    checks = {"temp_dir_writable": storage.is_writable()}
    ok = all(checks.values())
    body = ReadyResponse(status="ready" if ok else "not_ready", checks=checks)
    return JSONResponse(status_code=200 if ok else 503, content=body.model_dump())


@router.get("/tools", response_model=list[ToolDefinition])
def list_tools(registry: Annotated[ToolRegistry, Depends(get_registry)]) -> list[ToolDefinition]:
    return registry.list()


@router.get("/tools/{tool_id}", response_model=ToolDefinition)
def get_tool(
    tool_id: str, registry: Annotated[ToolRegistry, Depends(get_registry)]
) -> ToolDefinition:
    return registry.get(tool_id)
