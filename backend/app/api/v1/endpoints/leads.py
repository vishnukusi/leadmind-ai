from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select

from app.api.deps import CurrentUser, DBSession, require_roles
from app.models import ConsentRecord, Lead, LeadSource, SalesExecutive, User
from app.schemas.common import SalesExecOut
from app.schemas.lead import (
    LeadCreate,
    LeadDetailOut,
    LeadListResponse,
    LeadOut,
    LeadSourceOut,
    LeadUpdate,
    RequirementHistoryOut,
)
from app.services import lead_service

router = APIRouter(prefix="/leads", tags=["leads"])


def _serialize_lead(
    lead: Lead, sources: dict[uuid.UUID, str], execs: dict[uuid.UUID, str]
) -> LeadOut:
    data = LeadOut.model_validate(lead)
    data.source_name = sources.get(lead.source_id) if lead.source_id else None
    data.assigned_exec_name = execs.get(lead.assigned_exec_id) if lead.assigned_exec_id else None
    return data


@router.get("/sources", response_model=list[LeadSourceOut])
def list_sources(user: CurrentUser, db: DBSession) -> list[LeadSourceOut]:
    rows = db.scalars(
        select(LeadSource)
        .where(LeadSource.organization_id == user.organization_id)
        .order_by(LeadSource.name.asc())
    ).all()
    return [LeadSourceOut.model_validate(r) for r in rows]


@router.get("/executives", response_model=list[SalesExecOut])
def list_executives(user: CurrentUser, db: DBSession) -> list[SalesExecOut]:
    rows = db.scalars(
        select(SalesExecutive)
        .where(SalesExecutive.organization_id == user.organization_id)
        .order_by(SalesExecutive.display_name.asc())
    ).all()
    out: list[SalesExecOut] = []
    for ex in rows:
        cnt = (
            db.scalar(
                select(func.count(Lead.id)).where(
                    Lead.organization_id == user.organization_id,
                    Lead.assigned_exec_id == ex.id,
                    Lead.archived_at.is_(None),
                )
            )
            or 0
        )
        dto = SalesExecOut.model_validate(ex)
        dto.active_lead_count = int(cnt)
        out.append(dto)
    return out


@router.get("", response_model=LeadListResponse)
def list_leads(
    user: CurrentUser,
    db: DBSession,
    search: str | None = Query(default=None, max_length=120),
    status_filter: str | None = Query(default=None, alias="status"),
    assigned_exec_id: uuid.UUID | None = None,
    source_id: uuid.UUID | None = None,
    include_archived: bool = False,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
) -> LeadListResponse:
    rows, total = lead_service.list_leads_for_org(
        db,
        user.organization_id,
        search=search,
        status=status_filter,
        assigned_exec_id=assigned_exec_id,
        source_id=source_id,
        include_archived=include_archived,
        page=page,
        page_size=page_size,
    )
    sources = {
        s.id: s.name
        for s in db.scalars(
            select(LeadSource).where(LeadSource.organization_id == user.organization_id)
        ).all()
    }
    execs = {
        e.id: e.display_name
        for e in db.scalars(
            select(SalesExecutive).where(SalesExecutive.organization_id == user.organization_id)
        ).all()
    }
    return LeadListResponse(
        items=[_serialize_lead(r, sources, execs) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.post("", response_model=LeadOut, status_code=status.HTTP_201_CREATED)
def create_lead(payload: LeadCreate, user: CurrentUser, db: DBSession) -> LeadOut:
    lead = lead_service.create_lead(
        db,
        organization_id=user.organization_id,
        payload=payload,
        actor_user_id=user.id,
    )
    db.commit()
    db.refresh(lead)
    sources = {
        s.id: s.name
        for s in db.scalars(
            select(LeadSource).where(LeadSource.organization_id == user.organization_id)
        ).all()
    }
    execs = {
        e.id: e.display_name
        for e in db.scalars(
            select(SalesExecutive).where(SalesExecutive.organization_id == user.organization_id)
        ).all()
    }
    return _serialize_lead(lead, sources, execs)


@router.get("/{lead_id}", response_model=LeadDetailOut)
def get_lead(lead_id: uuid.UUID, user: CurrentUser, db: DBSession) -> LeadDetailOut:
    lead = lead_service.get_lead_for_org(db, user.organization_id, lead_id)
    consents = db.scalars(
        select(ConsentRecord)
        .where(
            ConsentRecord.organization_id == user.organization_id, ConsentRecord.lead_id == lead.id
        )
        .order_by(ConsentRecord.recorded_at.desc())
    ).all()
    sources = {
        s.id: s.name
        for s in db.scalars(
            select(LeadSource).where(LeadSource.organization_id == user.organization_id)
        ).all()
    }
    execs = {
        e.id: e.display_name
        for e in db.scalars(
            select(SalesExecutive).where(SalesExecutive.organization_id == user.organization_id)
        ).all()
    }
    base = _serialize_lead(lead, sources, execs)
    return LeadDetailOut(
        **base.model_dump(),
        requirement_history=[
            RequirementHistoryOut.model_validate(h) for h in lead.requirement_history
        ],
        consent_records=[
            {
                "id": str(c.id),
                "channel": c.channel,
                "consent_type": c.consent_type,
                "granted": c.granted,
                "source": c.source,
                "notes": c.notes,
                "recorded_at": c.recorded_at.isoformat(),
            }
            for c in consents
        ],
    )


@router.patch("/{lead_id}", response_model=LeadDetailOut)
def update_lead(
    lead_id: uuid.UUID, payload: LeadUpdate, user: CurrentUser, db: DBSession
) -> LeadDetailOut:
    lead = lead_service.get_lead_for_org(db, user.organization_id, lead_id)
    lead_service.update_lead(
        db,
        lead=lead,
        payload=payload,
        actor_user_id=user.id,
        changed_by=user.email,
    )
    db.commit()
    db.refresh(lead)
    return get_lead(lead_id, user, db)


@router.delete("/{lead_id}", status_code=status.HTTP_200_OK)
def archive_lead(
    lead_id: uuid.UUID,
    db: DBSession,
    user: Annotated[User, Depends(require_roles("admin", "manager"))],
) -> dict[str, object]:
    lead = lead_service.get_lead_for_org(db, user.organization_id, lead_id)
    lead_service.archive_lead(db, lead=lead, actor_user_id=user.id)
    db.commit()
    return {"ok": True, "archived_id": str(lead.id)}
