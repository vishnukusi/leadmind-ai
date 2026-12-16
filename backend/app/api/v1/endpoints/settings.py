from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import select

from app.api.deps import AppSettings, CurrentOrg, CurrentUser, DBSession, require_roles
from app.core.exceptions import ConflictError
from app.memory.hindsight_client import HindsightMemoryProvider
from app.models import OrganizationWhatsAppConfig, User
from app.schemas.common import OrganizationOut
from app.schemas.domain import SettingsUpdateRequest, WhatsAppConfigUpdate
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


@router.get("/whatsapp")
def get_whatsapp_config(
    org: CurrentOrg,
    db: DBSession,
    user: Annotated[User, Depends(require_roles("admin", "manager"))],
) -> dict[str, object]:
    _ = user
    cfg = db.scalar(
        select(OrganizationWhatsAppConfig).where(
            OrganizationWhatsAppConfig.organization_id == org.id
        )
    )
    if cfg is None:
        return {"configured": False, "config": None}
    return {
        "configured": cfg.is_active,
        "config": {
            "phone_number_id": cfg.phone_number_id,
            "display_label": cfg.display_label,
            "access_token_env_key": cfg.access_token_env_key,
            "is_active": cfg.is_active,
        },
    }


@router.put("/whatsapp")
def upsert_whatsapp_config(
    payload: WhatsAppConfigUpdate,
    org: CurrentOrg,
    db: DBSession,
    user: Annotated[User, Depends(require_roles("admin"))],
) -> dict[str, object]:
    phone_id = payload.phone_number_id.strip()
    env_key = payload.access_token_env_key.strip() if payload.access_token_env_key else None
    if env_key and (
        not env_key.startswith("WHATSAPP_TOKEN_") or not env_key.replace("_", "").isalnum()
    ):
        raise ConflictError("access_token_env_key must match WHATSAPP_TOKEN_<NAME>.")
    conflict = db.scalar(
        select(OrganizationWhatsAppConfig).where(
            OrganizationWhatsAppConfig.phone_number_id == phone_id,
            OrganizationWhatsAppConfig.organization_id != org.id,
        )
    )
    if conflict is not None:
        raise ConflictError("This WhatsApp phone_number_id is already bound to another workspace.")

    cfg = db.scalar(
        select(OrganizationWhatsAppConfig).where(
            OrganizationWhatsAppConfig.organization_id == org.id
        )
    )
    if cfg is None:
        cfg = OrganizationWhatsAppConfig(
            organization_id=org.id,
            phone_number_id=phone_id,
            display_label=payload.display_label,
            access_token_env_key=env_key,
            is_active=payload.is_active,
        )
        db.add(cfg)
    else:
        cfg.phone_number_id = phone_id
        cfg.display_label = payload.display_label
        cfg.access_token_env_key = env_key
        cfg.is_active = payload.is_active
    log_audit_event(
        db,
        organization_id=org.id,
        actor_user_id=user.id,
        actor_label=user.email,
        action="settings.whatsapp_updated",
        entity_type="organization",
        entity_id=org.id,
        details={"phone_number_id": phone_id, "is_active": cfg.is_active},
    )
    db.commit()
    return {
        "ok": True,
        "config": {
            "phone_number_id": cfg.phone_number_id,
            "display_label": cfg.display_label,
            "access_token_env_key": cfg.access_token_env_key,
            "is_active": cfg.is_active,
        },
    }
