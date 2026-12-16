from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError
from app.memory.base import build_prospect_bank_id
from app.models import (
    ConsentRecord,
    Lead,
    LeadRequirementHistory,
    LeadSource,
    SalesExecutive,
)
from app.schemas.lead import LeadCreate, LeadUpdate
from app.services.audit_service import log_audit_event

TRACKED_REQUIREMENT_FIELDS = (
    "property_type",
    "bedrooms",
    "preferred_location",
    "secondary_locations_json",
    "budget_min_inr",
    "budget_max_inr",
    "purchase_timeline",
    "amenities_json",
    "connectivity_preferences",
    "preferred_channel",
    "site_visit_interest",
)


def compute_qualification_score(lead: Lead) -> int:
    score = 0
    if lead.property_type:
        score += 10
    if lead.bedrooms is not None:
        score += 15
    if lead.preferred_location:
        score += 15
    if lead.budget_max_inr or lead.budget_min_inr:
        score += 20
    if lead.purchase_timeline:
        tl = lead.purchase_timeline.lower()
        score += 15 if any(k in tl for k in ("30", "immediate", "month", "urgent", "now")) else 10
    if lead.amenities_json:
        score += 5
    if lead.connectivity_preferences:
        score += 5
    if lead.preferred_channel:
        score += 5
    if lead.site_visit_interest:
        score += 10
    return min(100, score)


def record_requirement_change(
    db: Session,
    lead: Lead,
    *,
    field_name: str,
    old_value: Any,
    new_value: Any,
    reason: str | None = None,
    changed_by: str = "system",
    source_message_id: uuid.UUID | None = None,
) -> LeadRequirementHistory | None:
    if old_value == new_value:
        return None
    entry = LeadRequirementHistory(
        organization_id=lead.organization_id,
        lead_id=lead.id,
        field_name=field_name,
        old_value=old_value,
        new_value=new_value,
        reason=reason,
        changed_by=changed_by,
        source_message_id=source_message_id,
    )
    db.add(entry)
    db.flush()
    return entry


def get_lead_for_org(
    db: Session, organization_id: uuid.UUID, lead_id: uuid.UUID, *, include_archived: bool = True
) -> Lead:
    stmt = select(Lead).where(Lead.organization_id == organization_id, Lead.id == lead_id)
    if not include_archived:
        stmt = stmt.where(Lead.archived_at.is_(None))
    lead = db.scalar(stmt)
    if lead is None:
        raise NotFoundError("Lead")
    return lead


def list_leads_for_org(
    db: Session,
    organization_id: uuid.UUID,
    *,
    search: str | None = None,
    status: str | None = None,
    assigned_exec_id: uuid.UUID | None = None,
    source_id: uuid.UUID | None = None,
    include_archived: bool = False,
    page: int = 1,
    page_size: int = 25,
) -> tuple[list[Lead], int]:
    stmt = select(Lead).where(Lead.organization_id == organization_id)
    if not include_archived:
        stmt = stmt.where(Lead.archived_at.is_(None))
    if status:
        stmt = stmt.where(Lead.status == status)
    if assigned_exec_id:
        stmt = stmt.where(Lead.assigned_exec_id == assigned_exec_id)
    if source_id:
        stmt = stmt.where(Lead.source_id == source_id)
    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Lead.full_name.ilike(q),
                Lead.email.ilike(q),
                Lead.phone.ilike(q),
                Lead.preferred_location.ilike(q),
            )
        )

    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = list(
        db.scalars(
            stmt.order_by(Lead.updated_at.desc()).offset((page - 1) * page_size).limit(page_size)
        ).all()
    )
    return rows, total


def create_lead(
    db: Session,
    *,
    organization_id: uuid.UUID,
    payload: LeadCreate,
    actor_user_id: uuid.UUID | None = None,
    is_demo_data: bool = False,
) -> Lead:
    source_id = None
    if payload.source_slug:
        src = db.scalar(
            select(LeadSource).where(
                LeadSource.organization_id == organization_id,
                LeadSource.slug == payload.source_slug,
            )
        )
        if src:
            source_id = src.id

    lead_id = uuid.uuid4()
    assigned_id = payload.assigned_exec_id
    if assigned_id is not None:
        exec_obj = db.scalar(
            select(SalesExecutive).where(
                SalesExecutive.organization_id == organization_id,
                SalesExecutive.id == assigned_id,
            )
        )
        if exec_obj is None:
            assigned_id = None

    lead = Lead(
        id=lead_id,
        organization_id=organization_id,
        source_id=source_id,
        assigned_exec_id=assigned_id,
        full_name=payload.full_name.strip(),
        email=str(payload.email) if payload.email else None,
        phone=payload.phone.strip() if payload.phone else None,
        status=payload.status,
        priority=payload.priority,
        property_type=payload.property_type,
        bedrooms=payload.bedrooms,
        preferred_location=payload.preferred_location,
        secondary_locations_json=payload.secondary_locations,
        budget_min_inr=payload.budget_min_inr,
        budget_max_inr=payload.budget_max_inr,
        purchase_timeline=payload.purchase_timeline,
        amenities_json=payload.amenities,
        connectivity_preferences=payload.connectivity_preferences,
        preferred_channel=payload.preferred_channel,
        site_visit_interest=payload.site_visit_interest,
        notes=payload.notes,
        memory_bank_id=build_prospect_bank_id(organization_id, lead_id),
        is_demo_data=is_demo_data,
    )
    lead.qualification_score = compute_qualification_score(lead)
    db.add(lead)
    db.flush()

    db.add(
        ConsentRecord(
            organization_id=organization_id,
            lead_id=lead.id,
            channel=lead.preferred_channel,
            consent_type="sales_followup",
            granted=payload.consent_granted,
            source=payload.source_slug or "manual",
        )
    )
    log_audit_event(
        db,
        organization_id=organization_id,
        actor_user_id=actor_user_id,
        actor_label="user" if actor_user_id else "system",
        action="lead.created",
        entity_type="lead",
        entity_id=lead.id,
        details={"full_name": lead.full_name, "source": payload.source_slug},
    )
    db.flush()
    return lead


def update_lead(
    db: Session,
    *,
    lead: Lead,
    payload: LeadUpdate,
    actor_user_id: uuid.UUID | None = None,
    changed_by: str = "user",
) -> list[dict[str, Any]]:
    data = payload.model_dump(exclude_unset=True)
    reason = data.pop("change_reason", None)
    changes: list[dict[str, Any]] = []

    if "secondary_locations" in data:
        data["secondary_locations_json"] = data.pop("secondary_locations")
    if "amenities" in data:
        data["amenities_json"] = data.pop("amenities")

    if "assigned_exec_id" in data and data["assigned_exec_id"] is not None:
        exec_obj = db.scalar(
            select(SalesExecutive).where(
                SalesExecutive.organization_id == lead.organization_id,
                SalesExecutive.id == data["assigned_exec_id"],
            )
        )
        if exec_obj is None:
            data.pop("assigned_exec_id")

    for field, new_val in data.items():
        if field == "opted_out":
            if new_val != lead.opted_out:
                lead.opted_out = bool(new_val)
                lead.opted_out_at = datetime.now(UTC) if lead.opted_out else None
                db.add(
                    ConsentRecord(
                        organization_id=lead.organization_id,
                        lead_id=lead.id,
                        channel=lead.preferred_channel,
                        consent_type="sales_followup",
                        granted=not lead.opted_out,
                        source="crm_update",
                        notes=reason or "Updated via CRM",
                    )
                )
            continue
        old_val = getattr(lead, field)
        if old_val == new_val:
            continue
        setattr(lead, field, new_val)
        if field in TRACKED_REQUIREMENT_FIELDS:
            record_requirement_change(
                db,
                lead,
                field_name=field,
                old_value=old_val,
                new_value=new_val,
                reason=reason or "Updated in CRM",
                changed_by=changed_by,
            )
            changes.append({"field": field, "old": old_val, "new": new_val})

    lead.qualification_score = compute_qualification_score(lead)
    log_audit_event(
        db,
        organization_id=lead.organization_id,
        actor_user_id=actor_user_id,
        actor_label=changed_by,
        action="lead.updated",
        entity_type="lead",
        entity_id=lead.id,
        details={"changed_fields": list(data.keys()), "requirement_changes": len(changes)},
    )
    db.flush()
    return changes


def archive_lead(
    db: Session,
    *,
    lead: Lead,
    actor_user_id: uuid.UUID | None = None,
) -> Lead:
    lead.archived_at = datetime.now(UTC)
    log_audit_event(
        db,
        organization_id=lead.organization_id,
        actor_user_id=actor_user_id,
        actor_label="user",
        action="lead.archived",
        entity_type="lead",
        entity_id=lead.id,
    )
    db.flush()
    return lead
