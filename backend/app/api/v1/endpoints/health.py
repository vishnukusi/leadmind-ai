from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Request, Response, status

from app.api.deps import AppSettings, _extract_token
from app.core.database import check_database_connection
from app.core.security import decode_access_token
from app.memory.hindsight_client import HindsightMemoryProvider
from app.schemas.common import HealthComponent, SystemHealthResponse
from app.services.llm.factory import build_llm_provider
from app.services.messaging.whatsapp_cloud import WhatsAppCloudProvider

router = APIRouter(tags=["health"])


def _is_authenticated_request(request: Request) -> bool:
    token, _ = _extract_token(request)
    if not token:
        return False
    try:
        decode_access_token(token)
        return True
    except Exception:
        return False


@router.get("/health", status_code=status.HTTP_200_OK)
async def liveness() -> dict[str, str]:
    return {"status": "ok", "timestamp": datetime.now(UTC).isoformat()}


@router.get("/health/ready")
async def readiness(response: Response) -> dict[str, object]:
    db_ok, _db_err = check_database_connection()
    if not db_ok:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return {
        "status": "ready" if db_ok else "not_ready",
        "database": "connected" if db_ok else "unreachable",
        "timestamp": datetime.now(UTC).isoformat(),
    }


@router.get("/api/v1/health", response_model=SystemHealthResponse)
async def detailed_health(request: Request, settings: AppSettings) -> SystemHealthResponse:
    is_authed = _is_authenticated_request(request)
    db_ok, _db_err = check_database_connection()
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
    # Unauthenticated callers receive coarse status only (no internal endpoints,
    # exception strings, environment names, or model versions).
    return SystemHealthResponse(
        status=overall,
        app_name=settings.app_name,
        version=settings.app_version if is_authed else "redacted",
        environment=settings.app_env if is_authed else "redacted",
        database=HealthComponent(
            status="connected" if db_ok else "unreachable",
            detail=None,
        ),
        hindsight=HealthComponent(
            status=hs_health.status,
            detail=hs_health.error_message if is_authed else None,
            endpoint=hs_health.endpoint if is_authed else None,
            version=hs_health.version if is_authed else None,
        ),
        llm=HealthComponent(
            status=llm_status,
            detail=(
                (
                    f"{llm_provider.provider_name} / {llm_provider.model_name}"
                    if llm_provider.is_configured()
                    else (
                        "No LLM_API_KEY configured; deterministic fallback active."
                        if settings.allow_deterministic_fallback
                        else "No LLM_API_KEY configured."
                    )
                )
                if is_authed
                else None
            ),
            version=llm_provider.model_name if is_authed else None,
        ),
        messaging={
            "simulated_enabled": settings.simulated_channel_enabled,
            "whatsapp_configured": wa_provider.is_configured(),
        },
        timestamp=datetime.now(UTC),
    )
