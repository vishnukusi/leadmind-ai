from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class PaginatedResponse(BaseModel):
    items: list[Any]
    total: int
    page: int
    page_size: int


class LoginRequest(BaseModel):
    organization_slug: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)


class RegisterRequest(BaseModel):
    organization_name: str = Field(min_length=2, max_length=140)
    full_name: str = Field(min_length=2, max_length=140)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class UserOut(ORMModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    email: EmailStr
    full_name: str
    role: str
    is_active: bool
    created_at: datetime


class SalesExecOut(ORMModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    user_id: uuid.UUID
    display_name: str
    phone: str | None
    territory: str
    max_active_leads: int
    is_available: bool
    active_lead_count: int = 0


class OrganizationOut(ORMModel):
    id: uuid.UUID
    name: str
    slug: str
    domain: str
    city: str
    country: str
    description: str | None
    is_demo: bool
    settings_json: dict[str, Any]


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"  # noqa: S105
    expires_at: datetime
    user: UserOut
    organization: OrganizationOut


class HealthComponent(BaseModel):
    status: str
    detail: str | None = None
    endpoint: str | None = None
    version: str | None = None


class SystemHealthResponse(BaseModel):
    status: str
    app_name: str
    version: str
    environment: str
    database: HealthComponent
    hindsight: HealthComponent
    llm: HealthComponent
    messaging: dict[str, Any]
    timestamp: datetime
