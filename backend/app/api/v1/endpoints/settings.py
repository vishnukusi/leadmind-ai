from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.deps import AppSettings, CurrentOrg, CurrentUser, DBSession, require_roles
from app.memory.hindsight_client import HindsightMemoryProvider
from app.models import User
from app.schemas.common import OrganizationOut
from app.schemas.domain import SettingsUpdateRequest
from app.services.audit_service import log_audit_event
from app.services.llm.factory import build_llm_provider
from app.services.messaging.whatsapp_cloud import WhatsAppCloudProvider

router = APIRouter(prefix="/settings", tags=["settings"])


@router.get("")
async def get_settings_summary(
    user: CurrentUser,
    org: CurrentOrg,
    settings: AppSettings,
) -> dict[str, object]:
    _ = user
    hs = await HindsightMemoryProvider(settings).health()
    llm = build_llm_provider(settings)
    wa = WhatsAppCloudProvider(settings)
    return {
        "organization": OrganizationOut.model_validate(org).model_dump(mode="json"),
        "policy": {
            "followup_min_hours_between_contacts": (org.settings_json or {}).get(
                "followup_min_hours_between_contacts",
                settings.followup_min_hours_between_contacts,
            ),
            "followup_max_per_week": (org.settings_json or {}).get(
                "followup_max_per_week",
                settings.followup_max_per_week,
            ),
            "auto_handoff_on_visit": (org.settings_json or {}).get("auto_handoff_on_visit", True),
            "require_approval_for_outbound": (org.settings_json or {}).get(
                "require_approval_for_outbound", True
            ),
        },
        "integrations": {
            "hindsight": {
                "enabled": hs.enabled,
                "status": hs.status,
                "endpoint": hs.endpoint,
                "version": hs.version,
                "error_message": hs.error_message,
            },
            "llm": {
                "provider": settings.llm_provider,
                "model": settings.llm_model,
                "configured": llm.is_configured(),
                "deterministic_fallback_enabled": settings.allow_deterministic_fallback,
            },
            "messaging": {
                "simulated_enabled": settings.simulated_channel_enabled,
                "whatsapp_enabled": settings.whatsapp_enabled,
                "whatsapp_configured": wa.is_configured(),
            },
        },
    }


@router.patch("/policy")
def update_policy(
    payload: SettingsUpdateRequest,
    org: CurrentOrg,
    db: DBSession,
    user: Annotated[User, Depends(require_roles("admin", "manager"))],
) -> dict[str, object]:
    current = dict(org.settings_json or {})
    updates = payload.model_dump(exclude_unset=True)
    current.update(updates)
    org.settings_json = current
    log_audit_event(
        db,
        organization_id=org.id,
        actor_user_id=user.id,
        actor_label=user.email,
        action="settings.policy_updated",
        entity_type="organization",
        entity_id=org.id,
        details=updates,
    )
    db.commit()
    return {"ok": True, "policy": current}
