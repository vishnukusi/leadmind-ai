from __future__ import annotations

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Query, status
from sqlalchemy import asc, select

from app.api.deps import CurrentUser, DBSession
from app.core.exceptions import NotFoundError
from app.models import Appointment, Conversation, FollowupTask, Lead, Property, SalesExecutive
from app.schemas.domain import (
    AppointmentCreate,
    AppointmentOut,
    FollowupActionRequest,
    FollowupCreate,
    FollowupOut,
)
from app.services import followup_service
from app.services.lead_service import get_lead_for_org

router = APIRouter(prefix="/followups", tags=["followups"])


def _serialize_followup(
    task: FollowupTask,
    leads: dict[uuid.UUID, str],
    execs: dict[uuid.UUID, str],
) -> FollowupOut:
    dto = FollowupOut.model_validate(task)
    dto.lead_name = leads.get(task.lead_id)
    dto.assigned_exec_name = execs.get(task.assigned_exec_id) if task.assigned_exec_id else None
    return dto


@router.get("", response_model=list[FollowupOut])
def list_followups(
    user: CurrentUser,
    db: DBSession,
    bucket: str | None = Query(
        default=None, description="due_today|overdue|upcoming|pending_approval|completed"
    ),
    status_filter: str | None = Query(default=None, alias="status"),
    lead_id: uuid.UUID | None = None,
) -> list[FollowupOut]:
    now = datetime.now(UTC)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    today_end = now.replace(hour=23, minute=59, second=59, microsecond=999999)

    stmt = select(FollowupTask).where(FollowupTask.organization_id == user.organization_id)
    if lead_id:
        stmt = stmt.where(FollowupTask.lead_id == lead_id)
    if status_filter:
        stmt = stmt.where(FollowupTask.status == status_filter)
    if bucket == "overdue":
        stmt = stmt.where(
            FollowupTask.status.in_(("pending_approval", "scheduled")),
            FollowupTask.scheduled_for < now,
        )
    elif bucket == "due_today":
        stmt = stmt.where(
            FollowupTask.status.in_(("pending_approval", "scheduled")),
            FollowupTask.scheduled_for >= today_start,
            FollowupTask.scheduled_for <= today_end,
        )
    elif bucket == "upcoming":
        stmt = stmt.where(
            FollowupTask.status.in_(("pending_approval", "scheduled")),
            FollowupTask.scheduled_for > today_end,
        )
    elif bucket == "pending_approval":
        stmt = stmt.where(FollowupTask.status == "pending_approval")
    elif bucket == "completed":
        stmt = stmt.where(FollowupTask.status == "completed")

    tasks = db.scalars(stmt.order_by(asc(FollowupTask.scheduled_for))).all()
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
    return [_serialize_followup(t, leads, execs) for t in tasks]


@router.post("", response_model=FollowupOut, status_code=status.HTTP_201_CREATED)
def create_followup(payload: FollowupCreate, user: CurrentUser, db: DBSession) -> FollowupOut:
    lead = get_lead_for_org(db, user.organization_id, payload.lead_id)
    if payload.assigned_exec_id is not None:
        ex = db.scalar(
            select(SalesExecutive).where(
                SalesExecutive.organization_id == user.organization_id,
                SalesExecutive.id == payload.assigned_exec_id,
            )
        )
        if ex is None:
            raise NotFoundError("Sales executive")
    if payload.conversation_id is not None:
        conv = db.scalar(
            select(Conversation).where(
                Conversation.organization_id == user.organization_id,
                Conversation.id == payload.conversation_id,
            )
        )
        if conv is None:
            raise NotFoundError("Conversation")
    task, _ = followup_service.create_followup_task(
        db,
        organization_id=user.organization_id,
        lead=lead,
        title=payload.title,
        reason=payload.reason,
        scheduled_for=payload.scheduled_for,
        task_type=payload.task_type,
        suggested_message=payload.suggested_message,
        channel=payload.channel,
        priority=payload.priority,
        requires_approval=payload.requires_approval,
        assigned_exec_id=payload.assigned_exec_id,
        conversation_id=payload.conversation_id,
        idempotency_key=payload.idempotency_key,
        actor_user_id=user.id,
    )
    db.commit()
    db.refresh(task)
    return _serialize_followup(task, {lead.id: lead.full_name}, {})


@router.post("/{task_id}/action", response_model=FollowupOut)
def act_on_followup(
    task_id: uuid.UUID,
    payload: FollowupActionRequest,
    user: CurrentUser,
    db: DBSession,
) -> FollowupOut:
    task = followup_service.apply_followup_action(
        db,
        organization_id=user.organization_id,
        task_id=task_id,
        action=payload.action,
        actor_user_id=user.id,
        scheduled_for=payload.scheduled_for,
        edited_message=payload.edited_message,
        note=payload.note,
    )
    db.commit()
    db.refresh(task)
    lead = db.get(Lead, task.lead_id)
    return _serialize_followup(task, {lead.id: lead.full_name} if lead else {}, {})


@router.post("/run-due")
async def trigger_due_followups(user: CurrentUser, db: DBSession) -> dict[str, object]:
    summary = await followup_service.process_due_followups(db, organization_id=user.organization_id)
    db.commit()
    return summary


@router.get("/appointments", response_model=list[AppointmentOut])
def list_appointments(user: CurrentUser, db: DBSession) -> list[AppointmentOut]:
    rows = db.scalars(
        select(Appointment)
        .where(Appointment.organization_id == user.organization_id)
        .order_by(asc(Appointment.scheduled_for))
    ).all()
    return [AppointmentOut.model_validate(r) for r in rows]


@router.post("/appointments", response_model=AppointmentOut, status_code=status.HTTP_201_CREATED)
def create_appointment(
    payload: AppointmentCreate, user: CurrentUser, db: DBSession
) -> AppointmentOut:
    lead = get_lead_for_org(db, user.organization_id, payload.lead_id)
    if payload.property_id is not None:
        prop = db.scalar(
            select(Property).where(
                Property.organization_id == user.organization_id,
                Property.id == payload.property_id,
            )
        )
        if prop is None:
            raise NotFoundError("Property")
    if payload.assigned_exec_id is not None:
        ex = db.scalar(
            select(SalesExecutive).where(
                SalesExecutive.organization_id == user.organization_id,
                SalesExecutive.id == payload.assigned_exec_id,
            )
        )
        if ex is None:
            raise NotFoundError("Sales executive")
    sched = (
        payload.scheduled_for
        if payload.scheduled_for.tzinfo
        else payload.scheduled_for.replace(tzinfo=UTC)
    )
    appt = Appointment(
        organization_id=user.organization_id,
        lead_id=lead.id,
        property_id=payload.property_id,
        assigned_exec_id=payload.assigned_exec_id or lead.assigned_exec_id,
        title=payload.title,
        scheduled_for=sched,
        status="confirmed",
        channel=payload.channel,
        notes=payload.notes,
    )
    db.add(appt)
    db.commit()
    db.refresh(appt)
    return AppointmentOut.model_validate(appt)
