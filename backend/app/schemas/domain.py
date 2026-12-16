from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.schemas.common import ORMModel


class PropertyCreate(BaseModel):
    code: str = Field(min_length=2, max_length=40)
    name: str = Field(min_length=2, max_length=200)
    developer: str = "Owner / Direct"
    location: str = Field(min_length=2, max_length=120)
    micro_market: str | None = None
    property_type: str = "apartment"
    bedrooms: int = Field(ge=1, le=10)
    configuration: str = Field(min_length=2, max_length=80)
    price_min_inr: int = Field(ge=0)
    price_max_inr: int = Field(ge=0)
    carpet_area_sqft: int | None = Field(default=None, ge=100)
    amenities: list[str] = Field(default_factory=list)
    connectivity_info: str | None = None
    payment_plan_summary: str | None = None
    possession_date: str | None = None
    availability_status: Literal["available", "limited", "sold_out", "upcoming"] = "available"
    description: str | None = None
    source_label: str = "Manual Entry"
    is_demo_data: bool = False


class PropertyOut(ORMModel):
    id: uuid.UUID
    code: str
    name: str
    developer: str
    location: str
    micro_market: str | None
    property_type: str
    bedrooms: int
    configuration: str
    price_min_inr: int
    price_max_inr: int
    carpet_area_sqft: int | None
    amenities_json: list[str]
    connectivity_info: str | None
    payment_plan_summary: str | None
    possession_date: str | None
    availability_status: str
    description: str | None
    source_label: str
    is_demo_data: bool
    last_verified_at: datetime


class PropertyMatchOut(BaseModel):
    property: PropertyOut
    match_type: Literal["exact", "approximate"]
    match_score: float
    within_budget: bool
    budget_delta_inr: int | None = None
    reasons: list[str]
    concerns: list[str]


class FollowupCreate(BaseModel):
    lead_id: uuid.UUID
    title: str = Field(min_length=2, max_length=200)
    reason: str = Field(min_length=2, max_length=1000)
    suggested_message: str | None = None
    task_type: str = "follow_up_message"
    channel: Literal["whatsapp", "phone", "email", "simulated"] = "whatsapp"
    priority: Literal["low", "medium", "high", "urgent"] = "medium"
    scheduled_for: datetime
    requires_approval: bool = True
    assigned_exec_id: uuid.UUID | None = None
    conversation_id: uuid.UUID | None = None
    idempotency_key: str | None = None


class FollowupOut(ORMModel):
    id: uuid.UUID
    lead_id: uuid.UUID
    lead_name: str | None = None
    assigned_exec_id: uuid.UUID | None
    assigned_exec_name: str | None = None
    conversation_id: uuid.UUID | None
    idempotency_key: str
    task_type: str
    title: str
    reason: str
    suggested_message: str | None
    channel: str
    priority: str
    status: str
    requires_approval: bool
    scheduled_for: datetime
    next_retry_at: datetime | None
    retry_count: int
    max_retries: int
    last_error: str | None
    approved_at: datetime | None
    completed_at: datetime | None
    decision_context_json: dict[str, Any]
    created_at: datetime
    updated_at: datetime


class FollowupActionRequest(BaseModel):
    action: Literal["approve", "reject", "complete", "cancel", "reschedule"]
    scheduled_for: datetime | None = None
    edited_message: str | None = None
    note: str | None = None


class AppointmentCreate(BaseModel):
    lead_id: uuid.UUID
    property_id: uuid.UUID | None = None
    assigned_exec_id: uuid.UUID | None = None
    title: str = Field(min_length=2, max_length=200)
    scheduled_for: datetime
    channel: str = "site_visit"
    notes: str | None = None


class AppointmentOut(ORMModel):
    id: uuid.UUID
    lead_id: uuid.UUID
    property_id: uuid.UUID | None
    assigned_exec_id: uuid.UUID | None
    title: str
    scheduled_for: datetime
    status: str
    channel: str
    notes: str | None
    created_at: datetime


class HandoffCreate(BaseModel):
    lead_id: uuid.UUID
    conversation_id: uuid.UUID | None = None
    trigger_type: str = "manual_escalation"
    trigger_reason: str = Field(min_length=2, max_length=1000)
    priority: Literal["low", "medium", "high", "urgent"] = "high"
    assigned_exec_id: uuid.UUID | None = None


class HandoffUpdate(BaseModel):
    status: Literal["open", "assigned", "in_progress", "resolved"] | None = None
    priority: Literal["low", "medium", "high", "urgent"] | None = None
    assigned_exec_id: uuid.UUID | None = None
    executive_notes: str | None = None


class HandoffOut(ORMModel):
    id: uuid.UUID
    lead_id: uuid.UUID
    lead_name: str | None = None
    conversation_id: uuid.UUID | None
    assigned_exec_id: uuid.UUID | None
    assigned_exec_name: str | None = None
    trigger_type: str
    trigger_reason: str
    priority: str
    status: str
    briefing_json: dict[str, Any]
    executive_notes: str | None
    resolved_at: datetime | None
    created_at: datetime
    updated_at: datetime


class MemoryOperationLogOut(ORMModel):
    id: uuid.UUID
    lead_id: uuid.UUID | None
    bank_id: str
    operation: str
    status: str
    query_text: str | None
    result_count: int
    duration_ms: int | None
    error_message: str | None
    metadata_json: dict[str, Any]
    created_at: datetime


class MemoryCorrectionRequest(BaseModel):
    content: str = Field(min_length=3, max_length=1500)
    external_memory_id: str | None = None
    action: Literal["correction", "suppression", "note"] = "correction"


class MemoryRecallRequest(BaseModel):
    query: str = Field(min_length=1, max_length=500)
    budget: Literal["low", "mid", "high"] | None = None


class MemoryRetainRequest(BaseModel):
    content: str = Field(min_length=3, max_length=2000)
    context: str = "manual_sales_note"
    tags: list[str] = Field(default_factory=list)


class SettingsUpdateRequest(BaseModel):
    followup_min_hours_between_contacts: int | None = Field(default=None, ge=1, le=336)
    followup_max_per_week: int | None = Field(default=None, ge=1, le=20)
    auto_handoff_on_visit: bool | None = None
    require_approval_for_outbound: bool | None = None


class WhatsAppConfigUpdate(BaseModel):
    phone_number_id: str = Field(min_length=5, max_length=80)
    display_label: str | None = Field(default=None, max_length=120)
    access_token_env_key: str | None = Field(default=None, max_length=100)
    is_active: bool = True
