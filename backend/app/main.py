from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.endpoints.health import router as health_router
from app.api.v1.router import api_v1_router
from app.core.config import get_settings
from app.core.database import reset_db_state
from app.core.logging import configure_logging, get_logger
from app.core.rate_limit import rate_limiter

logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    configure_logging("DEBUG" if settings.debug else "INFO")
    logger.info(
        "LeadMind AI backend starting",
        extra={"extra_fields": {"env": settings.app_env, "version": settings.app_version}},
    )
    yield
    reset_db_state(None)
    logger.info("LeadMind AI backend stopped")


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "Memory-powered AI sales lead management and intelligent follow-up agent "
            "built with FastAPI, PostgreSQL, and Hindsight by Vectorize."
        ),
        lifespan=lifespan,
        docs_url="/docs" if settings.app_env != "production" else None,
        redoc_url="/redoc" if settings.app_env != "production" else None,
    )

    @app.middleware("http")
    async def security_and_rate_limit(request: Request, call_next):
        if settings.rate_limit_enabled and request.url.path.startswith("/api/"):
            client_ip = request.client.host if request.client else "unknown"
            is_auth = request.url.path in ("/api/v1/auth/login", "/api/v1/auth/register")
            limit = (
                settings.auth_rate_limit_per_minute if is_auth else settings.rate_limit_per_minute
            )
            scope = "auth" if is_auth else "api"
            allowed, retry_after = rate_limiter.allow(f"{scope}:{client_ip}", limit=limit)
            if not allowed:
                return JSONResponse(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    content={"detail": {"code": "rate_limited", "message": "Too many requests."}},
                    headers={"Retry-After": str(retry_after)},
                )
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response

    # Registered AFTER http middleware so Starlette executes CORSMiddleware outermost,
    # guaranteeing Access-Control-Allow-Origin is present on 429/500 responses too.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-CSRF-Token", "X-Hub-Signature-256"],
    )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled server error", exc_info=exc)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "detail": {"code": "internal_error", "message": "An unexpected error occurred."}
            },
        )

    @app.get("/", tags=["root"])
    async def root() -> dict[str, object]:
        return {
            "service": settings.app_name,
            "version": settings.app_version,
            "environment": settings.app_env,
            "demo_domain": "UrbanNest Realty (Hyderabad — Fictional Demonstration Data)",
            "docs": "/docs" if settings.app_env != "production" else None,
            "health": "/health/ready",
        }

    app.include_router(health_router)
    app.include_router(api_v1_router, prefix=settings.api_v1_prefix)
    return app


app = create_app()
