import asyncio
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response

from app.core.config import Settings
from app.core.errors import (
    BusyError,
    ClientBusyError,
    ErrorResponse,
    LimitExceededError,
    ValidationError,
)
from app.core.ratelimit import client_key, parse_networks
from app.storage.jobs import JobStorage
from app.tools.pdf.service import PdfOptimizeService

router = APIRouter(prefix="/api/v1/tools", responses={"4XX": {"model": ErrorResponse}})


def get_settings_dep(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


async def _read_limited(request: Request, max_bytes: int) -> bytes:
    declared = request.headers.get("content-length")
    if declared is not None:
        if not declared.isdigit():
            raise ValidationError("Invalid Content-Length.")
        if int(declared) > max_bytes:
            raise LimitExceededError("File exceeds the maximum allowed size.")
    chunks: list[bytes] = []
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > max_bytes:
            raise LimitExceededError("File exceeds the maximum allowed size.")
        chunks.append(chunk)
    return b"".join(chunks)


@router.post(
    "/optimize-pdf",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}, "description": "Optimized PDF"}},
)
async def optimize_pdf(
    request: Request, settings: Annotated[Settings, Depends(get_settings_dep)]
) -> Response:
    """Raw-body upload (Content-Type: application/pdf). Nothing is stored after the response."""
    sem: asyncio.Semaphore = request.app.state.job_slots
    active: dict[str, int] = request.app.state.client_jobs
    peer = request.client.host if request.client else None
    who = client_key(
        peer, request.headers.get("x-forwarded-for"), parse_networks(settings.trusted_proxies)
    )
    if active.get(who, 0) >= settings.max_jobs_per_client:
        raise ClientBusyError(
            "You already have a file being processed. Wait for it to finish, then try again."
        )
    if sem.locked():
        raise BusyError("The server is busy. Please try again in a moment.")
    active[who] = active.get(who, 0) + 1  # no await between the check and this line
    try:
        async with sem:
            return await _run(request, settings)
    finally:
        active[who] -= 1
        if active[who] <= 0:
            del active[who]


async def _run(request: Request, settings: Settings) -> Response:
    data = await _read_limited(request, settings.max_upload_bytes)
    storage: JobStorage = request.app.state.storage
    service = PdfOptimizeService(settings, storage)
    result = await asyncio.to_thread(service.process, data, request.headers.get("content-type"))
    return Response(
        content=result.data,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="optimized.pdf"',
            "X-Original-Size": str(result.original_size),
            "X-Optimized-Size": str(result.optimized_size),
            "X-Optimization-Result": "reduced" if result.reduced else "no-gain",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )
