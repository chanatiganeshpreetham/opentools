import asyncio
import contextlib
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.pdf_routes import router as pdf_router
from app.api.routes import router
from app.core.attempts import AttemptTracker
from app.core.config import Settings, get_settings
from app.core.errors import install_error_handlers
from app.core.headers import SecurityHeadersMiddleware
from app.core.middleware import RequestIdMiddleware
from app.core.ratelimit import RateLimitMiddleware, parse_networks
from app.registry.registry import build_default_registry
from app.storage.jobs import JobStorage


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    logging.basicConfig(level=settings.log_level.upper())
    storage = JobStorage(settings.temp_dir, settings.retention_minutes * 60)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        storage.sweep()  # crash recovery: clear jobs left by a previous run

        async def loop() -> None:
            while True:
                await asyncio.sleep(settings.cleanup_interval_seconds)
                storage.sweep()

        task = asyncio.create_task(loop())
        try:
            yield
        finally:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task

    docs = None if settings.env == "production" else "/docs"
    app = FastAPI(
        title="OpenTools API",
        version="0.1.0",
        lifespan=lifespan,
        docs_url=docs,
        redoc_url=None,
        openapi_url="/api/v1/openapi.json",
    )
    app.state.settings = settings
    app.state.storage = storage
    app.state.registry = build_default_registry()
    app.state.job_slots = asyncio.Semaphore(settings.max_concurrent_jobs)
    app.state.client_jobs = {}  # client address -> simultaneous server-side jobs
    app.state.attempts = AttemptTracker(
        settings.lockout_client_failures,
        settings.lockout_client_window_seconds,
        settings.lockout_file_failures,
        settings.lockout_file_window_seconds,
    )
    app.add_middleware(
        RateLimitMiddleware,
        enabled=settings.rate_limit_enabled,
        requests=settings.rate_limit_requests,
        write_requests=settings.rate_limit_write_requests,
        window_seconds=settings.rate_limit_window_seconds,
        password_requests=settings.rate_limit_password_requests,
        password_window_seconds=settings.rate_limit_password_window_seconds,
        trusted_proxies=parse_networks(settings.trusted_proxies),
    )
    app.add_middleware(SecurityHeadersMiddleware)
    app.add_middleware(
        CORSMiddleware, allow_origins=settings.origins, allow_methods=["GET"], allow_headers=[]
    )
    app.add_middleware(RequestIdMiddleware)
    install_error_handlers(app)
    app.include_router(router)
    app.include_router(pdf_router)
    return app
