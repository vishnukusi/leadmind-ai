from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.schemas.common import ORMModel


class ConversationCreate(BaseModel):
    lead_id: uuid.UUID
    channel: Literal["simulated", "whatsapp", "web_chat"] = "simulated"
    subject: str | None = Field(default=None, max_length=200)


class MessageOut(ORMModel):
    id: uuid.UUID
    conversation_id: uuid.UUID
    lead_id: uuid.UUID
    direction: str
    sender_type: str
    sender_name: str | None
    content: str
    channel: str
    external_message_id: str | None
    delivery_status: str
    ai_provider: str | None
    ai_model: str | None
    memory_used: bool
    metadata_json: dict[str, Any]
    created_at: datetime


class ConversationOut(ORMModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    lead_id: uuid.UUID
    channel: str
    status: str
    subject: str | None
    external_thread_id: str | None
    last_message_at: datetime | None
    created_at: datetime
    updated_at: datetime
    lead_name: str | None = None
    lead_status: str | None = None
    qualification_score: int = 0
    message_count: int = 0
    last_message_preview: str | None = None


class ConversationDetailOut(ConversationOut):
    messages: list[MessageOut] = Field(default_factory=list)


class ProspectMessageRequest(BaseModel):
    content: str = Field(min_length=1, max_length=4000)
    memory_enabled: bool = True
    auto_reply: bool = True
    sender_type: Literal["prospect", "human_exec"] = "prospect"
    external_message_id: str | None = None


class AgentTurnResultOut(BaseModel):
    inbound_message: MessageOut
    reply_message: MessageOut | None = None
    extracted_updates: dict[str, Any] = Field(default_factory=dict)
    changed_requirements: list[dict[str, Any]] = Field(default_factory=list)
    recalled_memories: list[dict[str, Any]] = Field(default_factory=list)
    memory_status: str
    memory_used: bool
    memory_error: str | None = None
    ai_provider: str
    ai_model: str
    ai_mode: str  # llm | deterministic_fallback | unavailable | manual
    recommended_properties: list[dict[str, Any]] = Field(default_factory=list)
    followup_created_id: uuid.UUID | None = None
    handoff_created_id: uuid.UUID | None = None
    qualification_score: int
    warnings: list[str] = Field(default_factory=list)


class MemoryCompareRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)


class MemoryCompareResponse(BaseModel):
    lead_id: uuid.UUID
    prospect_name: str
    message: str
    memory_enabled: dict[str, Any]
    memory_disabled: dict[str, Any]
    hindsight_status: str
    comparison_notes: list[str]
