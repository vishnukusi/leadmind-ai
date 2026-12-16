from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import JSON, Boolean, ForeignKey, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Organization(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "organizations"

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    slug: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    domain: Mapped[str] = mapped_column(
        String(120), default="residential_real_estate", nullable=False
    )
    city: Mapped[str] = mapped_column(String(100), default="Hyderabad", nullable=False)
    country: Mapped[str] = mapped_column(String(100), default="India", nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    settings_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)


class OrganizationWhatsAppConfig(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Organization-scoped WhatsApp Business Cloud API phone-number mapping.

    Maps a Meta ``phone_number_id`` strictly to a single tenant organization.
    Never stores raw plaintext access tokens in PostgreSQL; ``access_token_env_key``
    optionally names an environment variable holding the organization's token.
    """

    __tablename__ = "organization_whatsapp_configs"
    __table_args__ = (
        UniqueConstraint("organization_id", name="uq_org_wa_org"),
        UniqueConstraint("phone_number_id", name="uq_org_wa_phone_number_id"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    phone_number_id: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    display_label: Mapped[str | None] = mapped_column(String(120), nullable=True)
    access_token_env_key: Mapped[str | None] = mapped_column(String(100), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
