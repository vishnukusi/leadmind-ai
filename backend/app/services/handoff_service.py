from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.models import (
    Appointment,
    FollowupTask,
    Handoff,
    Lead,
    LeadRequirementHistory,
    Message,
    SalesExecutive,
)
from app.services.audit_service import log_audit_event
from app.services.property_matching_service import format_inr, match_properties_for_lead


def _pick_available_exec(
    db: Session, org_id: uuid.UUID, preferred_id: uuid.UUID | None
) -> uuid.UUID | None:
    if preferred_id is not None:
        valid = db.scalar(
            select(SalesExecutive.id).where(
                SalesExecutive.organization_id == org_id,
                SalesExecutive.id == preferred_id,
            )
        )
        if valid is not None:
            return valid
    execs = list(
        db.scalars(
            select(SalesExecutive).where(
                SalesExecutive.organization_id == org_id,
                SalesExecutive.is_available.is_(True),
            )
        ).all()
    )
    if not execs:
        return None
    # Load-balance by active lead count
    counts: list[tuple[int, uuid.UUID]] = []
    for ex in execs:
        c = (
            db.scalar(
                select(func.count(Lead.id)).where(
                    Lead.organization_id == org_id,
                    Lead.assigned_exec_id == ex.id,
                    Lead.archived_at.is_(None),
                )
            )
            or 0
        )
        counts.append((c, ex.id))
    counts.sort(key=lambda pair: pair[0])
    return counts[0][1]


def build_handoff_briefing(
    db: Session,
    lead: Lead,
    *,
    trigger_type: str,
    trigger_reason: str,
    recalled_memories: list[dict[str, Any]] | None = None,
    pending_promises: list[str] | None = None,
    objections: list[str] | None = None,
    recommended_next_action: str | None = None,
) -> dict[str, Any]:
    """Assemble a concise, truthful salesperson briefing from PostgreSQL + recalled Hindsight facts."""
    history_rows = list(
        db.scalars(
            select(LeadRequirementHistory)
            .where(
                LeadRequirementHistory.organization_id == lead.organization_id,
                LeadRequirementHistory.lead_id == lead.id,
            )
            .order_by(desc(LeadRequirementHistory.created_at))
            .limit(8)
        ).all()
    )
    recent_messages = list(
        db.scalars(
            select(Message)
            .where(
                Message.organization_id == lead.organization_id,
                Message.lead_id == lead.id,
            )
            .order_by(desc(Message.created_at))
            .limit(6)
        ).all()
    )
    recent_messages.reverse()

    open_followups = list(
        db.scalars(
            select(FollowupTask).where(
                FollowupTask.organization_id == lead.organization_id,
                FollowupTask.lead_id == lead.id,
                FollowupTask.status.in_(("pending_approval", "scheduled")),
            )
        ).all()
    )
    appointments = list(
        db.scalars(
            select(Appointment)
            .where(
                Appointment.organization_id == lead.organization_id,
                Appointment.lead_id == lead.id,
            )
            .order_by(desc(Appointment.scheduled_for))
            .limit(3)
        ).all()
    )
    matches = match_properties_for_lead(db, lead, limit=3)

    summary_lines = [f"{m.sender_type}: {m.content[:140]}" for m in recent_messages]
    budget_changes = [
        {
            "field": h.field_name,
            "from": h.old_value,
            "to": h.new_value,
            "reason": h.reason,
            "at": h.created_at.isoformat(),
        }
        for h in history_rows
    ]
    pending_items = list(pending_promises or [])
    for task in open_followups:
        pending_items.append(
            f"{task.title} (due {task.scheduled_for.strftime('%Y-%m-%d %H:%M UTC')})"
        )

    default_action = {
        "site_visit_request": "Confirm preferred visit date/time slot, share site location pin, and prepare brochure.",
        "negotiation": "Review approved pricing boundaries and initiate human commercial discussion.",
        "complaint": "Call or message with empathy immediately; do not use automated follow-ups until resolved.",
        "human_requested": "Reach out directly on the prospect's preferred channel introducing yourself with context.",
        "low_confidence": "Verify prospect requirement details and respond with verified catalogue facts.",
        "ready_to_buy": "Confirm unit availability and payment schedule with sales manager before booking commitment.",
    }.get(trigger_type, "Review requirements and continue on the prospect's preferred channel.")

    return {
        "generated_at": datetime.now(UTC).isoformat(),
        "prospect": {
            "id": str(lead.id),
            "name": lead.full_name,
            "phone": lead.phone,
            "email": lead.email,
            "preferred_channel": lead.preferred_channel,
            "status": lead.status,
            "qualification_score": lead.qualification_score,
        },
        "current_requirements": {
            "property_type": lead.property_type,
            "bedrooms": lead.bedrooms,
            "preferred_location": lead.preferred_location,
            "budget_min": format_inr(lead.budget_min_inr),
            "budget_max": format_inr(lead.budget_max_inr),
            "purchase_timeline": lead.purchase_timeline,
            "amenities": lead.amenities_json,
            "connectivity_preferences": lead.connectivity_preferences,
            "site_visit_interest": lead.site_visit_interest,
        },
        "requirement_changes": budget_changes,
        "conversation_summary": summary_lines,
        "objections": list(objections or []),
        "promises_pending": pending_items,
        "site_visit_status": (
            f"{appointments[0].status} — {appointments[0].title} ({appointments[0].scheduled_for.strftime('%Y-%m-%d %H:%M UTC')})"
            if appointments
            else (lead.site_visit_interest or "Not scheduled")
        ),
        "recommended_properties": [m.to_summary_dict() for m in matches],
        "relevant_memory": list(recalled_memories or []),
        "escalation_reason": trigger_reason,
        "recommended_next_action": recommended_next_action or default_action,
        "is_demo_data": lead.is_demo_data,
    }


def create_handoff(
    db: Session,
    *,
    lead: Lead,
    trigger_type: str,
    trigger_reason: str,
    priority: str = "high",
    conversation_id: uuid.UUID | None = None,
    assigned_exec_id: uuid.UUID | None = None,
    recalled_memories: list[dict[str, Any]] | None = None,
    pending_promises: list[str] | None = None,
    objections: list[str] | None = None,
    actor_user_id: uuid.UUID | None = None,
) -> Handoff:
    exec_id = _pick_available_exec(
        db, lead.organization_id, assigned_exec_id or lead.assigned_exec_id
    )
    briefing = build_handoff_briefing(
        db,
        lead,
        trigger_type=trigger_type,
        trigger_reason=trigger_reason,
        recalled_memories=recalled_memories,
        pending_promises=pending_promises,
        objections=objections,
    )
    handoff = Handoff(
        organization_id=lead.organization_id,
        lead_id=lead.id,
        conversation_id=conversation_id,
        assigned_exec_id=exec_id,
        trigger_type=trigger_type,
        trigger_reason=trigger_reason,
        priority=priority,
        status="assigned" if exec_id else "open",
        briefing_json=briefing,
    )
    db.add(handoff)
    if exec_id and lead.assigned_exec_id is None:
        lead.assigned_exec_id = exec_id
    db.flush()
    log_audit_event(
        db,
        organization_id=lead.organization_id,
        actor_user_id=actor_user_id,
        actor_label="user" if actor_user_id else "ai_agent",
        action="handoff.created",
        entity_type="handoff",
        entity_id=handoff.id,
        details={"lead_id": str(lead.id), "trigger_type": trigger_type, "priority": priority},
    )
    return handoff
