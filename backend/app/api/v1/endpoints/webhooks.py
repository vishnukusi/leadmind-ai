from __future__ import annotations

import hmac
import json

from fastapi import APIRouter, Header, Query, Request, Response, status
from sqlalchemy import select

from app.agents.orchestrator import AgentOrchestrator
from app.api.deps import AppSettings, DBSession
from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.core.security import verify_whatsapp_signature
from app.models import Conversation, Lead, Organization
from app.schemas.lead import LeadCreate
from app.services.audit_service import log_audit_event
from app.services.lead_service import create_lead

router = APIRouter(prefix="/webhooks/whatsapp", tags=["webhooks"])


@router.get("")
def verify_whatsapp_webhook(
    settings: AppSettings,
    hub_mode: str = Query(default="", alias="hub.mode"),
    hub_verify_token: str = Query(default="", alias="hub.verify_token"),
    hub_challenge: str = Query(default="", alias="hub.challenge"),
) -> Response:
    if not settings.whatsapp_verify_token:
        raise ForbiddenError("WhatsApp webhook verify token is not configured.")
    if hub_mode == "subscribe" and hmac.compare_digest(
        hub_verify_token, settings.whatsapp_verify_token
    ):
        return Response(content=hub_challenge, media_type="text/plain", status_code=200)
    raise ForbiddenError("Webhook verification failed.")


@router.post("", status_code=status.HTTP_200_OK)
async def receive_whatsapp_webhook(
    request: Request,
    db: DBSession,
    settings: AppSettings,
    x_hub_signature_256: str | None = Header(default=None, alias="X-Hub-Signature-256"),
) -> dict[str, object]:
    raw_body = await request.body()
    if not settings.whatsapp_enabled or not settings.whatsapp_app_secret:
        return {
            "received": False,
            "reason": "WhatsApp Cloud API webhook is not enabled/configured.",
        }
    if not verify_whatsapp_signature(raw_body, x_hub_signature_256, settings.whatsapp_app_secret):
        raise UnauthorizedError("Invalid webhook signature.")

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except json.JSONDecodeError:
        return {"received": False, "reason": "Malformed JSON payload."}

    org = db.scalar(select(Organization).order_by(Organization.created_at.asc()))
    if org is None:
        return {"received": False, "reason": "No organization provisioned."}

    processed = 0
    orchestrator = AgentOrchestrator(settings=settings)
    for entry in payload.get("entry", []):
        for change in entry.get("changes", []):
            value = change.get("value") or {}
            contacts = {
                c.get("wa_id"): (c.get("profile") or {}).get("name")
                for c in value.get("contacts", [])
            }
            for msg in value.get("messages", []):
                ext_id = msg.get("id")
                sender_phone = str(msg.get("from") or "").strip()
                text_body = ((msg.get("text") or {}).get("body") or "").strip()
                if not text_body or not sender_phone:
                    continue
                lead = db.scalar(
                    select(Lead).where(
                        Lead.organization_id == org.id,
                        Lead.phone == sender_phone,
                    )
                )
                if lead is None:
                    lead = create_lead(
                        db,
                        organization_id=org.id,
                        payload=LeadCreate(
                            full_name=contacts.get(sender_phone) or f"WhatsApp {sender_phone[-4:]}",
                            phone=sender_phone,
                            source_slug="whatsapp",
                            preferred_channel="whatsapp",
                        ),
                    )
                conv = db.scalar(
                    select(Conversation).where(
                        Conversation.organization_id == org.id,
                        Conversation.lead_id == lead.id,
                        Conversation.channel == "whatsapp",
                    )
                )
                if conv is None:
                    conv = Conversation(
                        organization_id=org.id,
                        lead_id=lead.id,
                        channel="whatsapp",
                        status="open",
                        subject=f"{lead.full_name} — WhatsApp",
                        external_thread_id=sender_phone,
                    )
                    db.add(conv)
                    db.flush()

                turn_res = await orchestrator.process_inbound_message(
                    db,
                    conversation=conv,
                    lead=lead,
                    raw_content=text_body,
                    memory_enabled=True,
                    auto_reply=True,
                    sender_type="prospect",
                    external_message_id=ext_id,
                )
                if turn_res.get("ai_mode") == "deduplicated":
                    continue
                log_audit_event(
                    db,
                    organization_id=org.id,
                    actor_label="whatsapp_webhook",
                    action="webhook.whatsapp_received",
                    entity_type="lead",
                    entity_id=lead.id,
                    details={"external_message_id": ext_id},
                )
                processed += 1

    db.commit()
    return {"received": True, "processed": processed}
