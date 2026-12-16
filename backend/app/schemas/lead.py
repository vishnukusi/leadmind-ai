from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, EmailStr, Field

from app.schemas.common import ORMModel

LeadStatus = Literal[
    "new",
    "contacted",
    "qualified",
    "visit_scheduled",
    "negotiation",
    "converted",
    "lost",
    "nurture",
]
PriorityLevel = Literal["low", "medium", "high", "urgent"]
ChannelType = Literal["whatsapp", "phone", "email", "simulated", "web_chat"]


class LeadSourceOut(ORMModel):
    id: uuid.UUID
    name: str
    slug: str
    channel_type: str


class RequirementHistoryOut(ORMModel):
    id: uuid.UUID
    field_name: str
    old_value: Any
    new_value: Any
    reason: str | None
    changed_by: str
    source_message_id: uuid.UUID | None
    created_at: datetime


class LeadCreate(BaseModel):
    full_name: str = Field(min_length=1, max_length=160)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=32)
    source_slug: str | None = "manual"
    assigned_exec_id: uuid.UUID | None = None
    status: LeadStatus = "new"
    priority: PriorityLevel = "medium"
    property_type: str | None = Field(default=None, max_length=80)
    bedrooms: int | None = Field(default=None, ge=1, le=10)
    preferred_location: str | None = Field(default=None, max_length=160)
    secondary_locations: list[str] = Field(default_factory=list)
    budget_min_inr: int | None = Field(default=None, ge=0)
    budget_max_inr: int | None = Field(default=None, ge=0)
    purchase_timeline: str | None = Field(default=None, max_length=120)
    amenities: list[str] = Field(default_factory=list)
    connectivity_preferences: str | None = None
    preferred_channel: ChannelType = "whatsapp"
    site_visit_interest: str | None = None
    notes: str | None = None
    consent_granted: bool = True


class LeadUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=160)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=32)
    assigned_exec_id: uuid.UUID | None = None
    status: LeadStatus | None = None
    priority: PriorityLevel | None = None
    property_type: str | None = Field(default=None, max_length=80)
    bedrooms: int | None = Field(default=None, ge=1, le=10)
    preferred_location: str | None = Field(default=None, max_length=160)
    secondary_locations: list[str] | None = None
    budget_min_inr: int | None = Field(default=None, ge=0)
    budget_max_inr: int | None = Field(default=None, ge=0)
    purchase_timeline: str | None = Field(default=None, max_length=120)
    amenities: list[str] | None = None
    connectivity_preferences: str | None = None
    preferred_channel: ChannelType | None = None
    site_visit_interest: str | None = None
    notes: str | None = None
    opted_out: bool | None = None
    change_reason: str | None = Field(default=None, max_length=255)


class LeadOut(ORMModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    source_id: uuid.UUID | None
    assigned_exec_id: uuid.UUID | None
    full_name: str
    email: str | None
    phone: str | None
    status: str
    priority: str
    property_type: str | None
    bedrooms: int | None
    preferred_location: str | None
    secondary_locations_json: list[str]
    budget_min_inr: int | None
    budget_max_inr: int | None
    purchase_timeline: str | None
    amenities_json: list[str]
    connectivity_preferences: str | None
    preferred_channel: str
    site_visit_interest: str | None
    notes: str | None
    qualification_score: int
    memory_bank_id: str
    opted_out: bool
    opted_out_at: datetime | None
    last_contacted_at: datetime | None
    archived_at: datetime | None
    is_demo_data: bool
    created_at: datetime
    updated_at: datetime
    source_name: str | None = None
    assigned_exec_name: str | None = None


class LeadDetailOut(LeadOut):
    requirement_history: list[RequirementHistoryOut] = Field(default_factory=list)
    consent_records: list[dict[str, Any]] = Field(default_factory=list)


class LeadListResponse(BaseModel):
    items: list[LeadOut]
    total: int
    page: int
    page_size: int
