"""Explicit error types and the uniform error envelope. Messages never include paths or traces."""

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException as StarletteHTTPException


class ErrorBody(BaseModel):
    code: str
    message: str
    request_id: str | None = None


class ErrorResponse(BaseModel):
    error: ErrorBody


class OpenToolsError(Exception):
    status_code = 400
    code = "bad_request"

    def __init__(self, message: str, headers: dict[str, str] | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.headers = headers or {}


class ValidationError(OpenToolsError):
    code = "validation_error"


class UnsupportedFormatError(OpenToolsError):
    status_code = 415
    code = "unsupported_format"


class LimitExceededError(OpenToolsError):
    status_code = 413
    code = "limit_exceeded"


class NotFoundError(OpenToolsError):
    status_code = 404
    code = "not_found"


class ProcessingError(OpenToolsError):
    status_code = 422
    code = "processing_error"


class EncryptedPdfError(ProcessingError):
    code = "encrypted_pdf"


class AlreadyEncryptedError(ProcessingError):
    code = "already_encrypted"


class NotEncryptedError(ProcessingError):
    code = "not_encrypted"


class PasswordRequiredError(ProcessingError):
    code = "password_required"


class WrongPasswordError(ProcessingError):
    code = "wrong_password"


class UnsupportedEncryptionError(ProcessingError):
    code = "unsupported_encryption"


class TooManyAttemptsError(OpenToolsError):
    status_code = 429
    code = "too_many_attempts"


class ToolUnavailableError(OpenToolsError):
    status_code = 503
    code = "tool_unavailable"


class JobTimeoutError(OpenToolsError):
    status_code = 504
    code = "timeout"


class BusyError(OpenToolsError):
    status_code = 503
    code = "busy"


class ClientBusyError(OpenToolsError):
    status_code = 429
    code = "client_busy"


def _respond(
    request: Request, status: int, code: str, message: str, headers: dict[str, str] | None = None
) -> JSONResponse:
    rid = getattr(request.state, "request_id", None)
    body = ErrorResponse(error=ErrorBody(code=code, message=message, request_id=rid))
    return JSONResponse(status_code=status, content=body.model_dump(), headers=headers)


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(OpenToolsError)
    async def _app_error(request: Request, exc: OpenToolsError) -> JSONResponse:
        return _respond(request, exc.status_code, exc.code, exc.message, exc.headers)

    @app.exception_handler(StarletteHTTPException)
    async def _http_error(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        code = "not_found" if exc.status_code == 404 else "http_error"
        msg = "Resource not found." if exc.status_code == 404 else "Request could not be handled."
        return _respond(request, exc.status_code, code, msg)

    @app.exception_handler(RequestValidationError)
    async def _req_error(request: Request, exc: RequestValidationError) -> JSONResponse:
        return _respond(request, 422, "validation_error", "Request parameters are invalid.")

    @app.exception_handler(Exception)
    async def _unhandled(request: Request, exc: Exception) -> JSONResponse:
        return _respond(request, 500, "internal_error", "An unexpected error occurred.")
