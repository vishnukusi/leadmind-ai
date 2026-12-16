from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import or_, select

from app.api.deps import CurrentOrg, CurrentUser, DBSession, require_roles
from app.core.exceptions import ConflictError, NotFoundError
from app.models import Property, User
from app.schemas.domain import PropertyCreate, PropertyMatchOut, PropertyOut
from app.services.lead_service import get_lead_for_org
from app.services.property_matching_service import match_properties_for_lead

router = APIRouter(prefix="/properties", tags=["properties"])


@router.get("", response_model=list[PropertyOut])
def list_properties(
    user: CurrentUser,
    db: DBSession,
    search: str | None = Query(default=None, max_length=120),
    location: str | None = None,
    bedrooms: int | None = Query(default=None, ge=1, le=10),
    max_price_inr: int | None = Query(default=None, ge=0),
    availability_status: str | None = None,
) -> list[PropertyOut]:
    stmt = select(Property).where(Property.organization_id == user.organization_id)
    if location:
        stmt = stmt.where(Property.location.ilike(f"%{location.strip()}%"))
    if bedrooms:
        stmt = stmt.where(Property.bedrooms == bedrooms)
    if max_price_inr:
        stmt = stmt.where(Property.price_min_inr <= max_price_inr)
    if availability_status:
        stmt = stmt.where(Property.availability_status == availability_status)
    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Property.name.ilike(q),
                Property.location.ilike(q),
                Property.code.ilike(q),
                Property.description.ilike(q),
            )
        )
    rows = db.scalars(stmt.order_by(Property.location.asc(), Property.price_min_inr.asc())).all()
    return [PropertyOut.model_validate(r) for r in rows]


@router.post("", response_model=PropertyOut, status_code=status.HTTP_201_CREATED)
def create_property(
    payload: PropertyCreate,
    db: DBSession,
    org: CurrentOrg,
    user: Annotated[User, Depends(require_roles("admin", "manager"))],
) -> PropertyOut:
    existing = db.scalar(
        select(Property).where(
            Property.organization_id == user.organization_id,
            Property.code == payload.code.strip().upper(),
        )
    )
    if existing is not None:
        raise ConflictError("A property with this code already exists.")
    if payload.price_max_inr < payload.price_min_inr:
        raise ConflictError("price_max_inr must be greater than or equal to price_min_inr.")
    # Only demo workspaces managed by an admin may explicitly flag a record as demo data.
    allow_demo_flag = bool(payload.is_demo_data and org.is_demo and user.role == "admin")
    prop = Property(
        organization_id=user.organization_id,
        code=payload.code.strip().upper(),
        name=payload.name.strip(),
        developer=payload.developer,
        location=payload.location.strip(),
        micro_market=payload.micro_market,
        property_type=payload.property_type,
        bedrooms=payload.bedrooms,
        configuration=payload.configuration,
        price_min_inr=payload.price_min_inr,
        price_max_inr=payload.price_max_inr,
        carpet_area_sqft=payload.carpet_area_sqft,
        amenities_json=payload.amenities,
        connectivity_info=payload.connectivity_info,
        payment_plan_summary=payload.payment_plan_summary,
        possession_date=payload.possession_date,
        availability_status=payload.availability_status,
        description=payload.description,
        source_label=payload.source_label,
        is_demo_data=allow_demo_flag,
    )
    db.add(prop)
    db.commit()
    db.refresh(prop)
    return PropertyOut.model_validate(prop)


@router.get("/match/{lead_id}", response_model=list[PropertyMatchOut])
def match_for_lead(
    lead_id: uuid.UUID,
    user: CurrentUser,
    db: DBSession,
    limit: int = Query(default=6, ge=1, le=20),
) -> list[PropertyMatchOut]:
    lead = get_lead_for_org(db, user.organization_id, lead_id)
    ranked = match_properties_for_lead(db, lead, limit=limit, persist_recommendations=True)
    db.commit()
    return [
        PropertyMatchOut(
            property=PropertyOut.model_validate(r.property),
            match_type=r.match_type,  # type: ignore[arg-type]
            match_score=round(r.match_score, 1),
            within_budget=r.within_budget,
            budget_delta_inr=r.budget_delta_inr,
            reasons=r.reasons,
            concerns=r.concerns,
        )
        for r in ranked
    ]


@router.get("/{property_id}", response_model=PropertyOut)
def get_property(property_id: uuid.UUID, user: CurrentUser, db: DBSession) -> PropertyOut:
    prop = db.scalar(
        select(Property).where(
            Property.organization_id == user.organization_id,
            Property.id == property_id,
        )
    )
    if prop is None:
        raise NotFoundError("Property")
    return PropertyOut.model_validate(prop)
