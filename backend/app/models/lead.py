from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, utcnow

LEAD_STATUSES = (
    "new",
    "contacted",
    "qualified",
    "visit_scheduled",
    "negotiation",
    "converted",
    "lost",
    "nurture",
)


class LeadSource(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "lead_sources"
    __table_args__ = (UniqueConstraint("organization_id", "slug", name="uq_lead_sources_org_slug"),)

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    slug: Mapped[str] = mapped_column(String(80), nullable=False)
    channel_type: Mapped[str] = mapped_column(String(60), default="digital", nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)


class Lead(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "leads"
    __table_args__ = (
        UniqueConstraint("organization_id", "id", name="uq_leads_org_id"),
        Index("ix_leads_org_status", "organization_id", "status"),
        Index("ix_leads_org_exec", "organization_id", "assigned_exec_id"),
        Index("ix_leads_org_archived", "organization_id", "archived_at"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    source_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("lead_sources.id", ondelete="SET NULL"), nullable=True
    )
    assigned_exec_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("sales_executives.id", ondelete="SET NULL"), nullable=True
    )

    full_name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    phone: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    status: Mapped[str] = mapped_column(String(40), default="new", nullable=False)
    priority: Mapped[str] = mapped_column(String(20), default="medium", nullable=False)

    # Current authoritative structured requirements (history tracked in lead_requirement_history)
    property_type: Mapped[str | None] = mapped_column(String(80), nullable=True)
    bedrooms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    preferred_location: Mapped[str | None] = mapped_column(String(160), nullable=True, index=True)
    secondary_locations_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    budget_min_inr: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    budget_max_inr: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    purchase_timeline: Mapped[str | None] = mapped_column(String(120), nullable=True)
    amenities_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    connectivity_preferences: Mapped[str | None] = mapped_column(Text, nullable=True)
    preferred_channel: Mapped[str] = mapped_column(String(40), default="whatsapp", nullable=False)
    site_visit_interest: Mapped[str | None] = mapped_column(String(120), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    qualification_score: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    memory_bank_id: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    opted_out: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    opted_out_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_contacted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_demo_data: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    source: Mapped[LeadSource | None] = relationship("LeadSource")
    assigned_exec: Mapped[SalesExecutive | None] = relationship("SalesExecutive")
    requirement_history: Mapped[list[LeadRequirementHistory]] = relationship(
        "LeadRequirementHistory",
        back_populates="lead",
        cascade="all, delete-orphan",
        order_by="desc(LeadRequirementHistory.created_at)",
    )


class LeadRequirementHistory(Base, UUIDPrimaryKeyMixin):
    """Immutable snapshot of every requirement change so history is never erased."""

    __tablename__ = "lead_requirement_history"
    __table_args__ = (
        Index("ix_req_hist_org_lead_created", "organization_id", "lead_id", "created_at"),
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
    field_name: Mapped[str] = mapped_column(String(80), nullable=False)
    old_value: Mapped[Any] = mapped_column(JSON, nullable=True)
    new_value: Mapped[Any] = mapped_column(JSON, nullable=True)
    reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    changed_by: Mapped[str] = mapped_column(String(120), default="system", nullable=False)
    source_message_id: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )

    lead: Mapped[Lead] = relationship("Lead", back_populates="requirement_history")


from app.models.user import SalesExecutive  # noqa: E402, F401
