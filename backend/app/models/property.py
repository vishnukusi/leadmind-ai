from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, utcnow


class Property(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "properties"
    __table_args__ = (
        UniqueConstraint("organization_id", "code", name="uq_property_org_code"),
        UniqueConstraint("organization_id", "id", name="uq_property_org_id"),
        Index("ix_properties_org_loc_bhk", "organization_id", "location", "bedrooms"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    code: Mapped[str] = mapped_column(String(40), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    developer: Mapped[str] = mapped_column(String(160), default="Owner / Direct", nullable=False)
    location: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    micro_market: Mapped[str | None] = mapped_column(String(120), nullable=True)
    property_type: Mapped[str] = mapped_column(String(60), default="apartment", nullable=False)
    bedrooms: Mapped[int] = mapped_column(Integer, nullable=False)
    configuration: Mapped[str] = mapped_column(String(80), nullable=False)  # e.g. "3 BHK Apartment"
    price_min_inr: Mapped[int] = mapped_column(BigInteger, nullable=False)
    price_max_inr: Mapped[int] = mapped_column(BigInteger, nullable=False)
    carpet_area_sqft: Mapped[int | None] = mapped_column(Integer, nullable=True)
    amenities_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    connectivity_info: Mapped[str | None] = mapped_column(Text, nullable=True)
    payment_plan_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    possession_date: Mapped[str | None] = mapped_column(String(80), nullable=True)
    availability_status: Mapped[str] = mapped_column(
        String(40), default="available", nullable=False
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_label: Mapped[str] = mapped_column(String(120), default="Manual Entry", nullable=False)
    is_demo_data: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=text("false"), nullable=False
    )
    last_verified_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )


class PropertyPreference(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "property_preferences"
    __table_args__ = (
        UniqueConstraint(
            "organization_id", "lead_id", "property_id", name="uq_prop_pref_lead_prop"
        ),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    lead_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("leads.id", ondelete="CASCADE"), nullable=False, index=True
    )
    property_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("properties.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    preference_type: Mapped[str] = mapped_column(String(40), default="recommended", nullable=False)
    match_type: Mapped[str] = mapped_column(String(30), default="exact", nullable=False)
    match_score: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    match_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    details_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
