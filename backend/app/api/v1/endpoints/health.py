from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Response, status

from app.api.deps import AppSettings
from app.core.database import check_database_connection
from app.memory.hindsight_client import HindsightMemoryProvider
from app.schemas.common import HealthComponent, SystemHealthResponse
from app.services.llm.factory import build_llm_provider
from app.services.messaging.whatsapp_cloud import WhatsAppCloudProvider

router = APIRouter(tags=["health"])


@router.get("/health", status_code=status.HTTP_200_OK)
async def liveness() -> dict[str, str]:
    return {"status": "ok", "timestamp": datetime.now(UTC).isoformat()}


@router.get("/health/ready")
async def readiness(response: Response) -> dict[str, object]:
    db_ok, db_err = check_database_connection()
    if not db_ok:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return {
        "status": "ready" if db_ok else "not_ready",
        "database": "connected" if db_ok else f"unreachable ({db_err})",
        "timestamp": datetime.now(UTC).isoformat(),
    }


@router.get("/api/v1/health", response_model=SystemHealthResponse)
async def detailed_health(settings: AppSettings) -> SystemHealthResponse:
    db_ok, db_err = check_database_connection()
    hs_provider = HindsightMemoryProvider(settings)
    hs_health = await hs_provider.health()
    llm_provider = build_llm_provider(settings)
    wa_provider = WhatsAppCloudProvider(settings)

    llm_status = (
        "configured"
        if llm_provider.is_configured()
        else ("disabled" if settings.llm_provider == "disabled" else "unconfigured")
    )
    overall = "ok" if db_ok else "degraded"
    return SystemHealthResponse(
        status=overall,
        app_name=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        database=HealthComponent(
            status="connected" if db_ok else "unreachable",
            detail=None if db_ok else db_err,
        ),
        hindsight=HealthComponent(
            status=hs_health.status,
            detail=hs_health.error_message,
            endpoint=hs_health.endpoint,
            version=hs_health.version,
        ),
        llm=HealthComponent(
            status=llm_status,
            detail=(
                f"{llm_provider.provider_name} / {llm_provider.model_name}"
                if llm_provider.is_configured()
                else (
                    "No LLM_API_KEY configured; deterministic fallback active."
                    if settings.allow_deterministic_fallback
                    else "No LLM_API_KEY configured."
                )
            ),
            version=llm_provider.model_name,
        ),
        messaging={
            "simulated_enabled": settings.simulated_channel_enabled,
            "whatsapp_configured": wa_provider.is_configured(),
        },
        timestamp=datetime.now(UTC),
    )
