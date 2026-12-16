from __future__ import annotations

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Query, status
from sqlalchemy import desc, select

from app.api.deps import CurrentUser, DBSession
from app.core.exceptions import NotFoundError
from app.models import Conversation, Handoff, Lead, SalesExecutive
from app.schemas.domain import HandoffCreate, HandoffOut, HandoffUpdate
from app.services.audit_service import log_audit_event
from app.services.handoff_service import create_handoff
from app.services.lead_service import get_lead_for_org

router = APIRouter(prefix="/handoffs", tags=["handoffs"])


def _serialize(
    h: Handoff,
    leads: dict[uuid.UUID, str],
    execs: dict[uuid.UUID, str],
) -> HandoffOut:
    dto = HandoffOut.model_validate(h)
    dto.lead_name = leads.get(h.lead_id)
    dto.assigned_exec_name = execs.get(h.assigned_exec_id) if h.assigned_exec_id else None
    return dto


@router.get("", response_model=list[HandoffOut])
def list_handoffs(
    user: CurrentUser,
    db: DBSession,
    status_filter: str | None = Query(default=None, alias="status"),
    priority: str | None = None,
) -> list[HandoffOut]:
    stmt = select(Handoff).where(Handoff.organization_id == user.organization_id)
    if status_filter:
        stmt = stmt.where(Handoff.status == status_filter)
    if priority:
        stmt = stmt.where(Handoff.priority == priority)
    rows = db.scalars(stmt.order_by(desc(Handoff.created_at))).all()
    leads = {
        ld.id: ld.full_name
        for ld in db.scalars(select(Lead).where(Lead.organization_id == user.organization_id)).all()
    }
    execs = {
        ex.id: ex.display_name
        for ex in db.scalars(
            select(SalesExecutive).where(SalesExecutive.organization_id == user.organization_id)
        ).all()
    }
    return [_serialize(r, leads, execs) for r in rows]


@router.post("", response_model=HandoffOut, status_code=status.HTTP_201_CREATED)
def create_manual_handoff(payload: HandoffCreate, user: CurrentUser, db: DBSession) -> HandoffOut:
    lead = get_lead_for_org(db, user.organization_id, payload.lead_id)
    if payload.conversation_id is not None:
        conv = db.scalar(
            select(Conversation).where(
                Conversation.organization_id == user.organization_id,
                Conversation.id == payload.conversation_id,
            )
        )
        if conv is None:
            raise NotFoundError("Conversation")
    if payload.assigned_exec_id is not None:
        ex = db.scalar(
            select(SalesExecutive).where(
                SalesExecutive.organization_id == user.organization_id,
                SalesExecutive.id == payload.assigned_exec_id,
            )
        )
        if ex is None:
            raise NotFoundError("Sales executive")
    h = create_handoff(
        db,
        lead=lead,
        trigger_type=payload.trigger_type,
        trigger_reason=payload.trigger_reason,
        priority=payload.priority,
        conversation_id=payload.conversation_id,
        assigned_exec_id=payload.assigned_exec_id,
        actor_user_id=user.id,
    )
    db.commit()
    db.refresh(h)
    execs = {
        ex.id: ex.display_name
        for ex in db.scalars(
            select(SalesExecutive).where(SalesExecutive.organization_id == user.organization_id)
        ).all()
    }
    return _serialize(h, {lead.id: lead.full_name}, execs)


@router.patch("/{handoff_id}", response_model=HandoffOut)
def update_handoff(
    handoff_id: uuid.UUID, payload: HandoffUpdate, user: CurrentUser, db: DBSession
) -> HandoffOut:
    h = db.scalar(
        select(Handoff).where(
            Handoff.organization_id == user.organization_id,
            Handoff.id == handoff_id,
        )
    )
    if h is None:
        raise NotFoundError("Handoff")
    data = payload.model_dump(exclude_unset=True)
    if "assigned_exec_id" in data and data["assigned_exec_id"] is not None:
        ex = db.scalar(
            select(SalesExecutive).where(
                SalesExecutive.organization_id == user.organization_id,
                SalesExecutive.id == data["assigned_exec_id"],
            )
        )
        if ex is None:
            data.pop("assigned_exec_id")
    for k, v in data.items():
        setattr(h, k, v)
    if h.status == "resolved" and h.resolved_at is None:
        h.resolved_at = datetime.now(UTC)
    log_audit_event(
        db,
        organization_id=user.organization_id,
        actor_user_id=user.id,
        actor_label=user.email,
        action="handoff.updated",
        entity_type="handoff",
        entity_id=h.id,
        details={"status": h.status},
    )
    db.commit()
    db.refresh(h)
    lead = db.get(Lead, h.lead_id)
    execs = {
        ex.id: ex.display_name
        for ex in db.scalars(
            select(SalesExecutive).where(SalesExecutive.organization_id == user.organization_id)
        ).all()
    }
    return _serialize(h, {lead.id: lead.full_name} if lead else {}, execs)
