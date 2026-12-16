from __future__ import annotations

import socket
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.agents.safety import guard_outbound_reply
from app.core.config import Settings, get_settings
from app.models import (
    Lead,
    Message,
    OrganizationWhatsAppConfig,
    OutboundMessage,
)
from app.services.messaging.whatsapp_cloud import (
    WhatsAppCloudProvider,
    resolve_org_whatsapp_token,
)


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def enqueue_outbound_message(
    db: Session,
    *,
    message: Message,
    lead: Lead,
    phone_number_id: str | None = None,
    is_opt_out_ack: bool = False,
    settings: Settings | None = None,
) -> OutboundMessage | None:
    """Enqueue an outbound WhatsApp message inside the caller's DB transaction (idempotent)."""
    if message.channel != "whatsapp":
        return None
    existing = db.scalar(select(OutboundMessage).where(OutboundMessage.message_id == message.id))
    if existing is not None:
        return existing

    recipient = (lead.phone or "").strip()
    if not recipient:
        message.delivery_status = "failed"
        meta = dict(message.metadata_json or {})
        meta["delivery_error"] = "Missing prospect phone number for WhatsApp delivery."
        message.metadata_json = meta
        return None

    cfg = settings or get_settings()
    resolved_phone_id = phone_number_id
    if not resolved_phone_id:
        wa_cfg = db.scalar(
            select(OrganizationWhatsAppConfig).where(
                OrganizationWhatsAppConfig.organization_id == message.organization_id,
                OrganizationWhatsAppConfig.is_active.is_(True),
            )
        )
        if wa_cfg is not None:
            resolved_phone_id = wa_cfg.phone_number_id

    outbox = OutboundMessage(
        organization_id=message.organization_id,
        message_id=message.id,
        conversation_id=message.conversation_id,
        lead_id=message.lead_id,
        idempotency_key=f"msg:{message.id}",
        channel=message.channel,
        recipient=recipient,
        phone_number_id=resolved_phone_id,
        content=message.content,
        status="queued",
        is_opt_out_ack=is_opt_out_ack,
        attempt_count=0,
        max_attempts=cfg.outbound_max_attempts,
    )
    db.add(outbox)
    db.flush()
    return outbox


async def process_outbound_queue(
    db: Session,
    *,
    organization_id: uuid.UUID | None = None,
    now: datetime | None = None,
    worker_id: str | None = None,
    limit: int = 50,
    settings: Settings | None = None,
    stale_after_seconds: int | None = None,
) -> dict[str, Any]:
    """Claim and deliver queued outbound WhatsApp replies with SKIP LOCKED, retry, and opt-out guards."""
    cfg = settings or get_settings()
    current = now or datetime.now(UTC)
    stale_secs = (
        stale_after_seconds if stale_after_seconds is not None else cfg.worker_stale_claim_seconds
    )
    claimant = worker_id or f"{socket.gethostname()}:{uuid.uuid4().hex[:8]}"

    # 1. Recover stale processing rows left by crashed workers
    stale_cutoff = current - timedelta(seconds=stale_secs)
    stale_stmt = select(OutboundMessage).where(
        OutboundMessage.status == "processing",
        OutboundMessage.claimed_at.is_not(None),
        OutboundMessage.claimed_at <= stale_cutoff,
    )
    if organization_id is not None:
        stale_stmt = stale_stmt.where(OutboundMessage.organization_id == organization_id)
    recovered = 0
    for stale_item in db.scalars(stale_stmt).all():
        if stale_item.attempt_count >= stale_item.max_attempts:
            stale_item.status = "failed"
            stale_item.last_error = "Delivery abandoned after repeated worker crashes."
            msg_row = db.get(Message, stale_item.message_id)
            if msg_row is not None and msg_row.delivery_status != "sent":
                msg_row.delivery_status = "failed"
        else:
            stale_item.status = "queued"
            stale_item.next_attempt_at = current
            stale_item.last_error = "Recovered from stale worker claim."
        stale_item.claimed_at = None
        stale_item.claimed_by = None
        recovered += 1
    if recovered:
        db.flush()

    # 2. Atomically claim queued rows using PostgreSQL SELECT ... FOR UPDATE SKIP LOCKED
    claim_stmt = (
        select(OutboundMessage)
        .where(
            OutboundMessage.status == "queued",
            or_(
                OutboundMessage.next_attempt_at.is_(None),
                OutboundMessage.next_attempt_at <= current,
            ),
        )
        .order_by(OutboundMessage.created_at.asc())
        .limit(limit)
    )
    if organization_id is not None:
        claim_stmt = claim_stmt.where(OutboundMessage.organization_id == organization_id)
    dialect = db.bind.dialect.name if db.bind is not None else ""
    if dialect == "postgresql":
        claim_stmt = claim_stmt.with_for_update(skip_locked=True)

    claimed = list(db.scalars(claim_stmt).all())
    for item in claimed:
        item.status = "processing"
        item.claimed_at = current
        item.claimed_by = claimant
        item.attempt_count += 1
    db.commit()

    summary: dict[str, Any] = {
        "recovered": recovered,
        "checked": len(claimed),
        "sent": 0,
        "retried": 0,
        "failed": 0,
        "cancelled": 0,
    }

    for item in claimed:
        msg = db.get(Message, item.message_id)
        lead = db.get(Lead, item.lead_id)
        if msg is not None and msg.delivery_status == "sent" and msg.external_message_id:
            # Crash happened right after Message updated; reconcile idempotently without resending
            item.status = "sent"
            item.provider_message_id = msg.external_message_id
            item.sent_at = current
            item.claimed_at = None
            item.claimed_by = None
            summary["sent"] += 1
            db.commit()
            continue

        if lead is None:
            item.status = "cancelled"
            item.last_error = "Lead record missing."
            item.claimed_at = None
            item.claimed_by = None
            if msg is not None:
                msg.delivery_status = "failed"
            summary["cancelled"] += 1
            db.commit()
            continue

        if lead.opted_out and not item.is_opt_out_ack:
            item.status = "cancelled"
            item.last_error = "Cancelled: prospect opted out prior to delivery."
            item.claimed_at = None
            item.claimed_by = None
            if msg is not None:
                msg.delivery_status = "cancelled"
            summary["cancelled"] += 1
            db.commit()
            continue

        safe_content, _ = guard_outbound_reply(item.content)

        wa_cfg = db.scalar(
            select(OrganizationWhatsAppConfig).where(
                OrganizationWhatsAppConfig.organization_id == item.organization_id,
                OrganizationWhatsAppConfig.is_active.is_(True),
            )
        )
        phone_number_id = item.phone_number_id or (wa_cfg.phone_number_id if wa_cfg else "")
        token = resolve_org_whatsapp_token(cfg, wa_cfg.access_token_env_key if wa_cfg else None)
        provider = WhatsAppCloudProvider(
            cfg,
            phone_number_id=phone_number_id,
            access_token=token,
        )
        res = await provider.send_message(
            recipient=item.recipient,
            content=safe_content,
            metadata={"idempotency_key": item.idempotency_key},
        )

        item.claimed_at = None
        item.claimed_by = None
        if res.ok:
            item.status = "sent"
            item.provider_message_id = res.external_message_id
            item.sent_at = current
            item.last_error = None
            item.next_attempt_at = None
            if msg is not None:
                msg.delivery_status = "sent"
                if res.external_message_id:
                    msg.external_message_id = res.external_message_id
            summary["sent"] += 1
        else:
            item.last_error = (res.error_message or "Outbound delivery failed.")[:400]
            if not res.retryable or item.attempt_count >= item.max_attempts:
                item.status = "failed"
                item.next_attempt_at = None
                if msg is not None:
                    msg.delivery_status = "failed"
                    meta = dict(msg.metadata_json or {})
                    meta["delivery_error"] = item.last_error
                    msg.metadata_json = meta
                summary["failed"] += 1
            else:
                backoff_minutes = 2 ** (item.attempt_count - 1)
                item.status = "queued"
                item.next_attempt_at = current + timedelta(minutes=backoff_minutes)
                if msg is not None:
                    msg.delivery_status = "queued"
                summary["retried"] += 1
        db.commit()

    return summary
