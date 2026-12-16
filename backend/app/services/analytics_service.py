from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from app.models import (
    LEAD_STATUSES,
    AgentActivityLog,
    Appointment,
    FollowupTask,
    Handoff,
    Lead,
    LeadSource,
    MemoryOperationLog,
    SalesExecutive,
)


def compute_dashboard_analytics(
    db: Session,
    organization_id: uuid.UUID,
    *,
    days: int | None = 30,
    status_filter: str | None = None,
) -> dict[str, Any]:
    now = datetime.now(UTC)
    cutoff = (now - timedelta(days=days)) if days and days > 0 else None

    lead_stmt = select(Lead).where(
        Lead.organization_id == organization_id,
        Lead.archived_at.is_(None),
    )
    if cutoff:
        lead_stmt = lead_stmt.where(Lead.created_at >= cutoff)
    if status_filter:
        lead_stmt = lead_stmt.where(Lead.status == status_filter)

    total_leads = db.scalar(select(func.count()).select_from(lead_stmt.subquery())) or 0

    def _count_status(*statuses: str) -> int:
        s = select(func.count(Lead.id)).where(
            Lead.organization_id == organization_id,
            Lead.archived_at.is_(None),
            Lead.status.in_(statuses),
        )
        if cutoff:
            s = s.where(Lead.created_at >= cutoff)
        return db.scalar(s) or 0

    new_leads = _count_status("new")
    qualified_leads = _count_status("qualified", "visit_scheduled", "negotiation", "converted")

    pipeline_counts = []
    for st in LEAD_STATUSES:
        c = (
            db.scalar(
                select(func.count(Lead.id)).where(
                    Lead.organization_id == organization_id,
                    Lead.archived_at.is_(None),
                    Lead.status == st,
                    *((Lead.created_at >= cutoff,) if cutoff else ()),
                )
            )
            or 0
        )
        pipeline_counts.append({"status": st, "count": c})

    # Lead sources (conditions in LEFT JOIN ON clause preserve zero-count sources accurately)
    join_cond = [
        Lead.source_id == LeadSource.id,
        Lead.organization_id == organization_id,
        Lead.archived_at.is_(None),
    ]
    if cutoff:
        join_cond.append(Lead.created_at >= cutoff)
    src_rows = db.execute(
        select(LeadSource.name, func.count(Lead.id))
        .outerjoin(Lead, and_(*join_cond))
        .where(LeadSource.organization_id == organization_id)
        .group_by(LeadSource.name)
    ).all()
    sources = [{"source": name, "count": int(count)} for name, count in src_rows]

    # Follow-ups
    today_end = now.replace(hour=23, minute=59, second=59, microsecond=0)
    followups_due_today = (
        db.scalar(
            select(func.count(FollowupTask.id)).where(
                FollowupTask.organization_id == organization_id,
                FollowupTask.status.in_(("pending_approval", "scheduled")),
                FollowupTask.scheduled_for
                >= now.replace(hour=0, minute=0, second=0, microsecond=0),
                FollowupTask.scheduled_for <= today_end,
            )
        )
        or 0
    )
    overdue_followups = (
        db.scalar(
            select(func.count(FollowupTask.id)).where(
                FollowupTask.organization_id == organization_id,
                FollowupTask.status.in_(("pending_approval", "scheduled")),
                FollowupTask.scheduled_for < now,
            )
        )
        or 0
    )
    pending_approvals = (
        db.scalar(
            select(func.count(FollowupTask.id)).where(
                FollowupTask.organization_id == organization_id,
                FollowupTask.status == "pending_approval",
            )
        )
        or 0
    )

    site_visits_scheduled = (
        db.scalar(
            select(func.count(Appointment.id)).where(
                Appointment.organization_id == organization_id,
                Appointment.status.in_(("requested", "confirmed", "rescheduled")),
            )
        )
        or 0
    )

    # Salesperson workload
    execs = list(
        db.scalars(
            select(SalesExecutive).where(SalesExecutive.organization_id == organization_id)
        ).all()
    )
    workload = []
    for ex in execs:
        active = (
            db.scalar(
                select(func.count(Lead.id)).where(
                    Lead.organization_id == organization_id,
                    Lead.assigned_exec_id == ex.id,
                    Lead.archived_at.is_(None),
                )
            )
            or 0
        )
        open_handoffs_exec = (
            db.scalar(
                select(func.count(Handoff.id)).where(
                    Handoff.organization_id == organization_id,
                    Handoff.assigned_exec_id == ex.id,
                    Handoff.status.in_(("open", "assigned", "in_progress")),
                )
            )
            or 0
        )
        workload.append(
            {
                "executive": ex.display_name,
                "territory": ex.territory,
                "active_leads": active,
                "capacity": ex.max_active_leads,
                "open_handoffs": open_handoffs_exec,
            }
        )

    # Handoffs summary
    handoff_rows = db.execute(
        select(Handoff.trigger_type, func.count(Handoff.id))
        .where(Handoff.organization_id == organization_id)
        .group_by(Handoff.trigger_type)
    ).all()
    open_handoffs = (
        db.scalar(
            select(func.count(Handoff.id)).where(
                Handoff.organization_id == organization_id,
                Handoff.status.in_(("open", "assigned", "in_progress")),
            )
        )
        or 0
    )

    # Agent activity
    agent_rows = db.execute(
        select(AgentActivityLog.action_type, func.count(AgentActivityLog.id))
        .where(AgentActivityLog.organization_id == organization_id)
        .group_by(AgentActivityLog.action_type)
    ).all()
    total_agent_runs = (
        db.scalar(
            select(func.count(AgentActivityLog.id)).where(
                AgentActivityLog.organization_id == organization_id
            )
        )
        or 0
    )

    # Memory operations telemetry
    mem_rows = db.execute(
        select(
            MemoryOperationLog.operation,
            MemoryOperationLog.status,
            func.count(MemoryOperationLog.id),
        )
        .where(MemoryOperationLog.organization_id == organization_id)
        .group_by(MemoryOperationLog.operation, MemoryOperationLog.status)
    ).all()
    memory_ops = [{"operation": op, "status": st, "count": int(cnt)} for op, st, cnt in mem_rows]
    memory_success = sum(m["count"] for m in memory_ops if m["status"] == "success")
    memory_failures = sum(
        m["count"] for m in memory_ops if m["status"] in ("failed", "unavailable")
    )

    demo_count = (
        db.scalar(
            select(func.count(Lead.id)).where(
                Lead.organization_id == organization_id,
                Lead.is_demo_data.is_(True),
            )
        )
        or 0
    )

    return {
        "generated_at": now.isoformat(),
        "window_days": days,
        "contains_demo_data": demo_count > 0,
        "kpis": {
            "total_leads": total_leads,
            "new_leads": new_leads,
            "qualified_leads": qualified_leads,
            "followups_due_today": followups_due_today,
            "overdue_followups": overdue_followups,
            "pending_approvals": pending_approvals,
            "site_visits_scheduled": site_visits_scheduled,
            "open_handoffs": open_handoffs,
            "total_agent_runs": total_agent_runs,
            "memory_ops_success": memory_success,
            "memory_ops_failed": memory_failures,
        },
        "pipeline": pipeline_counts,
        "sources": sources,
        "workload": workload,
        "handoff_triggers": [{"trigger": t, "count": int(c)} for t, c in handoff_rows],
        "agent_activity": [{"action": a, "count": int(c)} for a, c in agent_rows],
        "memory_operations": memory_ops,
    }
