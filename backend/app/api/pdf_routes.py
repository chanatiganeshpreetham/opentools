import asyncio
import hashlib
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response

from app.core.attempts import AttemptTracker
from app.core.config import Settings
from app.core.errors import (
    BusyError,
    ClientBusyError,
    ErrorResponse,
    LimitExceededError,
    PasswordRequiredError,
    TooManyAttemptsError,
    ValidationError,
    WrongPasswordError,
)
from app.core.ratelimit import client_key, parse_networks
from app.storage.jobs import JobStorage
from app.tools.pdf.form import parse_form
from app.tools.pdf.lock import (
    MAX_PROTECT_PASSWORD_BYTES,
    MAX_UNLOCK_PASSWORD_BYTES,
    PdfLockService,
    ProtectOptions,
    check_protect_password,
    decode_password,
)
from app.tools.pdf.service import PdfOptimizeService

FORM_SLACK = 16 * 1024  # room for the password fields and multipart framing around the file
PROTECT_FIELDS = frozenset(
    {"password", "owner_password", "allow_print", "allow_copy", "allow_modify", "allow_annotate"}
)
UNLOCK_FIELDS = frozenset({"password"})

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


def _client(request: Request, settings: Settings) -> str:
    peer = request.client.host if request.client else None
    return client_key(
        peer, request.headers.get("x-forwarded-for"), parse_networks(settings.trusted_proxies)
    )


@asynccontextmanager
async def job_slot(request: Request, settings: Settings) -> AsyncIterator[None]:
    """Per-client concurrent-job limit plus the global concurrency semaphore."""
    sem: asyncio.Semaphore = request.app.state.job_slots
    active: dict[str, int] = request.app.state.client_jobs
    who = _client(request, settings)
    if active.get(who, 0) >= settings.max_jobs_per_client:
        raise ClientBusyError(
            "You already have a file being processed. Wait for it to finish, then try again."
        )
    if sem.locked():
        raise BusyError("The server is busy. Please try again in a moment.")
    active[who] = active.get(who, 0) + 1  # no await between the check and this line
    try:
        async with sem:
            yield
    finally:
        active[who] -= 1
        if active[who] <= 0:
            del active[who]


@router.post(
    "/optimize-pdf",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}, "description": "Optimized PDF"}},
)
async def optimize_pdf(
    request: Request, settings: Annotated[Settings, Depends(get_settings_dep)]
) -> Response:
    """Raw-body upload (Content-Type: application/pdf). Nothing is stored after the response."""
    async with job_slot(request, settings):
        return await _run(request, settings)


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


def _flag(fields: dict[str, bytes], name: str) -> bool:
    raw = fields.get(name)
    if raw is None:
        return True  # default: allowed
    if raw in (b"true", b"1"):
        return True
    if raw in (b"false", b"0"):
        return False
    raise ValidationError(f"Option {name} must be true or false.")


def _pdf_response(data: bytes, filename: str) -> Response:
    return Response(
        content=data,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post(
    "/protect-pdf",
    response_class=Response,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "multipart/form-data": {
                    "schema": {
                        "type": "object",
                        "required": ["password", "file"],
                        "properties": {
                            "password": {
                                "type": "string",
                                "description": "Open password, 1-127 UTF-8 bytes.",
                            },
                            "owner_password": {
                                "type": "string",
                                "description": "Optional; must differ.",
                            },
                            "allow_print": {"type": "string", "enum": ["true", "false"]},
                            "allow_copy": {"type": "string", "enum": ["true", "false"]},
                            "allow_modify": {"type": "string", "enum": ["true", "false"]},
                            "allow_annotate": {"type": "string", "enum": ["true", "false"]},
                            "file": {"type": "string", "format": "binary"},
                        },
                    }
                }
            },
        }
    },
    responses={200: {"content": {"application/pdf": {}}, "description": "Password-protected PDF"}},
)
async def protect_pdf(
    request: Request, settings: Annotated[Settings, Depends(get_settings_dep)]
) -> Response:
    """Adds an AES-256 password. multipart/form-data; the password is never in the URL."""
    async with job_slot(request, settings):
        body = await _read_limited(request, settings.max_upload_bytes + FORM_SLACK)
        form = parse_form(body, request.headers.get("content-type"), PROTECT_FIELDS)
        del body
        user = decode_password(
            form.fields.get("password", b""), max_bytes=MAX_PROTECT_PASSWORD_BYTES
        )
        if not user:
            raise ValidationError("A password is required.")
        owner_raw = form.fields.get("owner_password", b"")
        owner = decode_password(owner_raw, max_bytes=MAX_PROTECT_PASSWORD_BYTES) or None
        check_protect_password(user)
        if owner is not None:
            check_protect_password(owner)
            if owner == user:
                raise ValidationError("The owner password must be different from the password.")
        opts = ProtectOptions(
            user,
            owner,
            _flag(form.fields, "allow_print"),
            _flag(form.fields, "allow_copy"),
            _flag(form.fields, "allow_modify"),
            _flag(form.fields, "allow_annotate"),
        )
        storage: JobStorage = request.app.state.storage
        service = PdfLockService(settings, storage)
        out = await asyncio.to_thread(service.protect, form.file, form.file_type, opts)
        return _pdf_response(out, "protected.pdf")


@router.post(
    "/unlock-pdf",
    response_class=Response,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "multipart/form-data": {
                    "schema": {
                        "type": "object",
                        "required": ["file"],
                        "properties": {
                            "password": {
                                "type": "string",
                                "description": "Blank for owner-only files.",
                            },
                            "file": {"type": "string", "format": "binary"},
                        },
                    }
                }
            },
        }
    },
    responses={200: {"content": {"application/pdf": {}}, "description": "Unlocked PDF"}},
)
async def unlock_pdf(
    request: Request, settings: Annotated[Settings, Depends(get_settings_dep)]
) -> Response:
    """Removes a password the user supplies (one attempt per request; no guessing)."""
    tracker: AttemptTracker = request.app.state.attempts
    who = _client(request, settings)
    retry = tracker.client_retry_after(who)
    if retry:
        raise _locked(retry)
    async with job_slot(request, settings):
        body = await _read_limited(request, settings.max_upload_bytes + FORM_SLACK)
        form = parse_form(body, request.headers.get("content-type"), UNLOCK_FIELDS)
        del body
        password = decode_password(
            form.fields.get("password", b""), max_bytes=MAX_UNLOCK_PASSWORD_BYTES
        )
        fingerprint = hashlib.sha256(form.file).hexdigest()
        retry = tracker.file_retry_after(fingerprint)
        if retry:
            raise _locked(retry)
        storage: JobStorage = request.app.state.storage
        service = PdfLockService(settings, storage)
        try:
            out = await asyncio.to_thread(service.unlock, form.file, form.file_type, password)
        except (WrongPasswordError, PasswordRequiredError):
            tracker.record_failure(who, fingerprint)
            raise
        return _pdf_response(out, "unlocked.pdf")


def _locked(retry: int) -> TooManyAttemptsError:
    minutes = max(1, -(-retry // 60))
    return TooManyAttemptsError(
        f"Too many attempts. Please wait {minutes} minute{'s' if minutes != 1 else ''} "
        "before trying again.",
        headers={"Retry-After": str(retry)},
    )
