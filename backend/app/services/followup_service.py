from __future__ import annotations

import hashlib
import socket
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import ConflictError, NotFoundError
from app.models import (
    Conversation,
    FollowupTask,
    Lead,
    Message,
    Organization,
    OrganizationWhatsAppConfig,
)
from app.services.audit_service import log_audit_event
from app.services.messaging.simulated import SimulatedMessagingProvider
from app.services.messaging.whatsapp_cloud import (
    WhatsAppCloudProvider,
    resolve_org_whatsapp_token,
)


def build_idempotency_key(
    lead_id: uuid.UUID, task_type: str, bucket_iso: str, hint: str = ""
) -> str:
    raw = f"{lead_id}:{task_type}:{bucket_iso}:{hint}"
    return f"{task_type}:{hashlib.sha256(raw.encode()).hexdigest()[:24]}"


def check_contact_policy(
    db: Session,
    lead: Lead,
    org: Organization,
    *,
    ignore_frequency: bool = False,
    now: datetime | None = None,
) -> tuple[bool, str | None]:
    if lead.opted_out:
        return False, "Prospect has opted out of automated follow-ups."
    if lead.archived_at is not None:
        return False, "Lead is archived."
    if ignore_frequency:
        return True, None

    cfg = get_settings()
    policy = org.settings_json or {}
    min_hours = int(
        policy.get("followup_min_hours_between_contacts", cfg.followup_min_hours_between_contacts)
    )
    max_per_week = int(policy.get("followup_max_per_week", cfg.followup_max_per_week))
    current = now or datetime.now(UTC)

    last = lead.last_contacted_at
    if last is not None:
        last_utc = last if last.tzinfo else last.replace(tzinfo=UTC)
        if (current - last_utc) < timedelta(hours=min_hours):
            return (
                False,
                f"Contact frequency limit: last contacted within {min_hours}h policy window.",
            )

    week_ago = current - timedelta(days=7)
    recent_sent = (
        db.scalar(
            select(func.count(FollowupTask.id)).where(
                FollowupTask.organization_id == lead.organization_id,
                FollowupTask.lead_id == lead.id,
                FollowupTask.status == "completed",
                FollowupTask.completed_at >= week_ago,
            )
        )
        or 0
    )
    if recent_sent >= max_per_week:
        return False, f"Weekly follow-up cap ({max_per_week}/week) reached."
    return True, None


def create_followup_task(
    db: Session,
    *,
    organization_id: uuid.UUID,
    lead: Lead,
    title: str,
    reason: str,
    scheduled_for: datetime,
    task_type: str = "follow_up_message",
    suggested_message: str | None = None,
    channel: str | None = None,
    priority: str = "medium",
    requires_approval: bool = True,
    assigned_exec_id: uuid.UUID | None = None,
    conversation_id: uuid.UUID | None = None,
    idempotency_key: str | None = None,
    decision_context: dict[str, Any] | None = None,
    actor_user_id: uuid.UUID | None = None,
) -> tuple[FollowupTask, bool]:
    """Create a follow-up task idempotently. Returns ``(task, created_flag)``."""
    sched_utc = scheduled_for if scheduled_for.tzinfo else scheduled_for.replace(tzinfo=UTC)
    key = idempotency_key or build_idempotency_key(
        lead.id, task_type, sched_utc.strftime("%Y-%m-%d-%H"), title[:40]
    )
    existing = db.scalar(
        select(FollowupTask).where(
            FollowupTask.organization_id == organization_id,
            FollowupTask.idempotency_key == key,
        )
    )
    if existing is not None:
        return existing, False

    initial_status = "pending_approval" if requires_approval else "scheduled"
    if lead.opted_out:
        initial_status = "cancelled"
        reason = f"{reason} [Auto-cancelled: prospect opted out]"

    task = FollowupTask(
        organization_id=organization_id,
        lead_id=lead.id,
        assigned_exec_id=assigned_exec_id or lead.assigned_exec_id,
        conversation_id=conversation_id,
        idempotency_key=key,
        task_type=task_type,
        title=title[:200],
        reason=reason,
        suggested_message=suggested_message,
        channel=channel or lead.preferred_channel or "whatsapp",
        priority=priority,
        status=initial_status,
        requires_approval=requires_approval,
        scheduled_for=sched_utc,
        max_retries=get_settings().worker_max_retries,
        decision_context_json=decision_context or {},
    )
    db.add(task)
    db.flush()
    log_audit_event(
        db,
        organization_id=organization_id,
        actor_user_id=actor_user_id,
        actor_label="user" if actor_user_id else "ai_agent",
        action="followup.created",
        entity_type="followup_task",
        entity_id=task.id,
        details={"lead_id": str(lead.id), "status": task.status, "task_type": task_type},
    )
    return task, True


def apply_followup_action(
    db: Session,
    *,
    organization_id: uuid.UUID,
    task_id: uuid.UUID,
    action: str,
    actor_user_id: uuid.UUID,
    scheduled_for: datetime | None = None,
    edited_message: str | None = None,
    note: str | None = None,
) -> FollowupTask:
    task = db.scalar(
        select(FollowupTask).where(
            FollowupTask.organization_id == organization_id,
            FollowupTask.id == task_id,
        )
    )
    if task is None:
        raise NotFoundError("Follow-up task")

    now = datetime.now(UTC)
    if edited_message is not None:
        task.suggested_message = edited_message

    if action == "approve":
        if task.status not in ("pending_approval", "failed"):
            raise ConflictError(f"Cannot approve task in status '{task.status}'.")
        lead = db.scalar(
            select(Lead).where(Lead.id == task.lead_id, Lead.organization_id == organization_id)
        )
        if lead and lead.opted_out:
            raise ConflictError("Cannot approve follow-up for an opted-out prospect.")
        task.status = "scheduled"
        task.approved_by_user_id = actor_user_id
        task.approved_at = now
        task.last_error = None
    elif action == "reject":
        if task.status == "processing":
            raise ConflictError("Cannot reject a task while it is actively being processed.")
        task.status = "cancelled"
        task.last_error = note or "Rejected during human review."
    elif action == "cancel":
        if task.status == "processing":
            raise ConflictError("Cannot cancel a task while it is actively being processed.")
        task.status = "cancelled"
        task.last_error = note or "Cancelled by user."
    elif action == "complete":
        if task.status == "processing":
            raise ConflictError("Cannot complete a task while it is actively being processed.")
        task.status = "completed"
        task.completed_at = now
    elif action == "reschedule":
        if task.status == "processing":
            raise ConflictError("Cannot reschedule a task while it is actively being processed.")
        if scheduled_for is None:
            raise ConflictError("scheduled_for is required to reschedule.")
        lead = db.scalar(
            select(Lead).where(Lead.id == task.lead_id, Lead.organization_id == organization_id)
        )
        if lead and lead.opted_out:
            raise ConflictError("Cannot reschedule follow-up for an opted-out prospect.")
        task.scheduled_for = (
            scheduled_for if scheduled_for.tzinfo else scheduled_for.replace(tzinfo=UTC)
        )
        if task.status in ("failed", "cancelled"):
            task.status = "pending_approval" if task.requires_approval else "scheduled"
            task.last_error = None

    if note:
        ctx = dict(task.decision_context_json or {})
        ctx["last_note"] = note
        task.decision_context_json = ctx

    log_audit_event(
        db,
        organization_id=organization_id,
        actor_user_id=actor_user_id,
        actor_label="user",
        action=f"followup.{action}",
        entity_type="followup_task",
        entity_id=task.id,
        details={"status": task.status},
    )
    db.flush()
    return task


def _release_claim(task: FollowupTask) -> None:
    task.claimed_at = None
    task.claimed_by = None
    task.claim_token = None


async def process_due_followups(
    db: Session,
    *,
    organization_id: uuid.UUID | None = None,
    now: datetime | None = None,
    worker_id: str | None = None,
    stale_claim_seconds: int | None = None,
) -> dict[str, Any]:
    """Atomically claim and execute due follow-ups using SKIP LOCKED, stale recovery, and idempotency."""
    settings = get_settings()
    current = now or datetime.now(UTC)
    stale_secs = (
        stale_claim_seconds
        if stale_claim_seconds is not None
        else settings.worker_stale_claim_seconds
    )
    claimant = worker_id or f"{socket.gethostname()}:{uuid.uuid4().hex[:8]}"

    # 1. Recover stale processing claims left by crashed workers
    stale_cutoff = current - timedelta(seconds=stale_secs)
    stale_stmt = select(FollowupTask).where(
        FollowupTask.status == "processing",
        FollowupTask.claimed_at.is_not(None),
        FollowupTask.claimed_at <= stale_cutoff,
    )
    if organization_id is not None:
        stale_stmt = stale_stmt.where(FollowupTask.organization_id == organization_id)
    recovered = 0
    for stale_task in db.scalars(stale_stmt).all():
        _release_claim(stale_task)
        stale_task.status = "scheduled"
        stale_task.last_error = "Recovered from stale worker claim."
        recovered += 1
    if recovered:
        db.flush()

    # 2. Atomically claim due scheduled tasks with PostgreSQL FOR UPDATE SKIP LOCKED
    stmt = (
        select(FollowupTask)
        .where(
            FollowupTask.status == "scheduled",
            FollowupTask.scheduled_for <= current,
            or_(
                FollowupTask.next_retry_at.is_(None),
                FollowupTask.next_retry_at <= current,
            ),
        )
        .order_by(FollowupTask.scheduled_for.asc())
        .limit(50)
    )
    if organization_id is not None:
        stmt = stmt.where(FollowupTask.organization_id == organization_id)
    dialect = db.bind.dialect.name if db.bind is not None else ""
    if dialect == "postgresql":
        stmt = stmt.with_for_update(skip_locked=True)

    tasks = list(db.scalars(stmt).all())
    claim_tokens: dict[uuid.UUID, str] = {}
    for task in tasks:
        token = uuid.uuid4().hex
        task.status = "processing"
        task.claimed_at = current
        task.claimed_by = claimant
        task.claim_token = token
        claim_tokens[task.id] = token
    # Persist claims immediately so concurrent workers / API calls skip these rows.
    db.commit()

    simulated = SimulatedMessagingProvider()
    summary = {
        "recovered": recovered,
        "checked": len(tasks),
        "completed": 0,
        "skipped_policy": 0,
        "failed": 0,
        "retried": 0,
    }

    for task in tasks:
        expected_token = claim_tokens[task.id]
        db.refresh(task)
        if task.status != "processing" or task.claim_token != expected_token:
            continue

        lead = db.get(Lead, task.lead_id)
        org = db.get(Organization, task.organization_id)
        if lead is None or org is None:
            task.status = "failed"
            task.last_error = "Lead or organization missing."
            _release_claim(task)
            summary["failed"] += 1
            db.commit()
            continue

        if lead.opted_out:
            task.status = "cancelled"
            task.last_error = "Cancelled automatically: prospect opted out."
            _release_claim(task)
            summary["skipped_policy"] += 1
            db.commit()
            continue

        # Duplicate-send safeguard if a previous attempt delivered before crashing
        ctx = dict(task.decision_context_json or {})
        if ctx.get("delivered_message_id"):
            task.status = "completed"
            task.completed_at = current
            task.last_error = None
            task.next_retry_at = None
            _release_claim(task)
            summary["completed"] += 1
            db.commit()
            continue

        # Policy gate for automated sends (ignore frequency only for manual site-visit reminders)
        allowed, block_reason = check_contact_policy(
            db,
            lead,
            org,
            ignore_frequency=task.task_type == "visit_confirmation",
            now=current,
        )
        if not allowed:
            task.status = "scheduled"
            task.next_retry_at = current + timedelta(hours=6)
            task.last_error = block_reason
            _release_claim(task)
            summary["skipped_policy"] += 1
            db.commit()
            continue

        body = (task.suggested_message or f"Follow-up reminder: {task.title}").strip()
        try:
            wa_cfg = db.scalar(
                select(OrganizationWhatsAppConfig).where(
                    OrganizationWhatsAppConfig.organization_id == task.organization_id,
                    OrganizationWhatsAppConfig.is_active.is_(True),
                )
            )
            wa_token = resolve_org_whatsapp_token(
                settings, wa_cfg.access_token_env_key if wa_cfg else None
            )
            whatsapp = WhatsAppCloudProvider(
                settings,
                phone_number_id=wa_cfg.phone_number_id if wa_cfg else None,
                access_token=wa_token,
            )
            if task.channel == "whatsapp" and whatsapp.is_configured() and lead.phone:
                send_res = await whatsapp.send_message(
                    recipient=lead.phone,
                    content=body,
                    metadata={"idempotency_key": task.idempotency_key},
                )
            else:
                send_res = await simulated.send_message(
                    recipient=lead.phone or lead.email or str(lead.id), content=body
                )

            if not send_res.ok:
                raise RuntimeError(send_res.error_message or "Messaging provider failed.")

            # Persist message inside lead conversation if present (tenant + lead scoped)
            conv = None
            if task.conversation_id:
                conv = db.scalar(
                    select(Conversation).where(
                        Conversation.id == task.conversation_id,
                        Conversation.organization_id == task.organization_id,
                        Conversation.lead_id == lead.id,
                    )
                )
            if conv is None:
                conv = db.scalar(
                    select(Conversation)
                    .where(
                        Conversation.organization_id == task.organization_id,
                        Conversation.lead_id == lead.id,
                    )
                    .order_by(Conversation.created_at.desc())
                )
            msg_ext_id = send_res.external_message_id or f"followup:{task.idempotency_key}"
            if conv is not None:
                existing_msg = db.scalar(
                    select(Message).where(
                        Message.organization_id == task.organization_id,
                        Message.external_message_id == msg_ext_id,
                    )
                )
                if existing_msg is None:
                    db.add(
                        Message(
                            organization_id=task.organization_id,
                            conversation_id=conv.id,
                            lead_id=lead.id,
                            direction="outbound",
                            sender_type="ai_agent",
                            sender_name="LeadMind Follow-up Engine",
                            content=body,
                            channel=send_res.channel,
                            external_message_id=msg_ext_id,
                            delivery_status=send_res.delivery_status,
                            memory_used=bool(ctx.get("memory_used")),
                            metadata_json={
                                "followup_task_id": str(task.id),
                                "simulated": send_res.simulated,
                                "reason": task.reason,
                            },
                        )
                    )
                    conv.last_message_at = current

            ctx["delivered_message_id"] = msg_ext_id
            task.decision_context_json = ctx
            lead.last_contacted_at = current
            task.status = "completed"
            task.completed_at = current
            task.last_error = None
            task.next_retry_at = None
            _release_claim(task)
            summary["completed"] += 1
        except Exception as exc:
            task.retry_count += 1
            task.last_error = str(exc)[:400]
            _release_claim(task)
            if task.retry_count >= task.max_retries:
                task.status = "failed"
                summary["failed"] += 1
            else:
                backoff_minutes = 5 * (2 ** (task.retry_count - 1))
                task.status = "scheduled"
                task.next_retry_at = current + timedelta(minutes=backoff_minutes)
                summary["retried"] += 1
        db.commit()

    return summary
