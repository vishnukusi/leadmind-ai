from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc, select

from app.api.deps import CurrentUser, DBSession, require_roles
from app.models import AgentActivityLog, AuditEvent, User
from app.services.analytics_service import compute_dashboard_analytics

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/dashboard")
def dashboard_analytics(
    user: CurrentUser,
    db: DBSession,
    days: int = Query(default=30, ge=0, le=365),
    status_filter: str | None = Query(default=None, alias="status"),
) -> dict[str, object]:
    return compute_dashboard_analytics(
        db,
        user.organization_id,
        days=days if days > 0 else None,
        status_filter=status_filter,
    )


@router.get("/activity")
def recent_agent_activity(
    user: CurrentUser,
    db: DBSession,
    limit: int = Query(default=30, ge=1, le=100),
) -> list[dict[str, object]]:
    rows = db.scalars(
        select(AgentActivityLog)
        .where(AgentActivityLog.organization_id == user.organization_id)
        .order_by(desc(AgentActivityLog.created_at))
        .limit(limit)
    ).all()
    return [
        {
            "id": str(r.id),
            "lead_id": str(r.lead_id) if r.lead_id else None,
            "action_type": r.action_type,
            "summary": r.summary,
            "provider": r.provider,
            "model": r.model,
            "memory_used": r.memory_used,
            "status": r.status,
            "error_detail": r.error_detail,
            "latency_ms": r.latency_ms,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.get("/audit")
def recent_audit_events(
    db: DBSession,
    user: Annotated[User, Depends(require_roles("admin", "manager"))],
    limit: int = Query(default=40, ge=1, le=200),
) -> list[dict[str, object]]:
    rows = db.scalars(
        select(AuditEvent)
        .where(AuditEvent.organization_id == user.organization_id)
        .order_by(desc(AuditEvent.created_at))
        .limit(limit)
    ).all()
    return [
        {
            "id": str(r.id),
            "actor_label": r.actor_label,
            "action": r.action,
            "entity_type": r.entity_type,
            "entity_id": r.entity_id,
            "details": r.details_json,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]
