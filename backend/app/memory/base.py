from __future__ import annotations

import re
import uuid
from dataclasses import dataclass, field
from typing import Any, Protocol

_BANK_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{3,160}$")


def build_prospect_bank_id(organization_id: uuid.UUID | str, lead_id: uuid.UUID | str) -> str:
    """Deterministic tenant + prospect isolated Hindsight bank ID."""
    org_clean = str(organization_id).replace("-", "")
    lead_clean = str(lead_id).replace("-", "")
    bank_id = f"org_{org_clean}__lead_{lead_clean}"
    if not _BANK_ID_RE.match(bank_id):
        raise ValueError("Invalid characters when constructing memory bank identifier.")
    return bank_id


def validate_bank_id(bank_id: str) -> str:
    if not _BANK_ID_RE.match(bank_id):
        raise ValueError("Malformed memory bank identifier.")
    return bank_id


@dataclass(slots=True)
class MemoryItem:
    text: str
    memory_id: str | None = None
    memory_type: str = "world"
    timestamp: str | None = None
    score: float | None = None
    document_id: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(slots=True)
class MemoryOperationResult:
    ok: bool
    status: str  # success | failed | unavailable | disabled
    bank_id: str
    operation: str
    duration_ms: int = 0
    items: list[MemoryItem] = field(default_factory=list)
    reflection_text: str | None = None
    based_on: list[dict[str, Any]] = field(default_factory=list)
    memory_ids: list[str] = field(default_factory=list)
    error_message: str | None = None
    raw: dict[str, Any] = field(default_factory=dict)


@dataclass(slots=True)
class MemoryHealthStatus:
    configured: bool
    enabled: bool
    reachable: bool
    status: str  # connected | unreachable | disabled | error
    endpoint: str | None = None
    version: str | None = None
    error_message: str | None = None


class MemoryProvider(Protocol):
    async def health(self) -> MemoryHealthStatus: ...

    async def ensure_bank(self, bank_id: str, prospect_name: str) -> None: ...

    async def retain(
        self,
        bank_id: str,
        content: str,
        *,
        context: str | None = None,
        document_id: str | None = None,
        timestamp: str | None = None,
        tags: list[str] | None = None,
        metadata: dict[str, str] | None = None,
        update_mode: str | None = None,
    ) -> MemoryOperationResult: ...

    async def recall(
        self,
        bank_id: str,
        query: str,
        *,
        budget: str = "mid",
        tags: list[str] | None = None,
        max_tokens: int = 2048,
    ) -> MemoryOperationResult: ...

    async def reflect(
        self,
        bank_id: str,
        query: str,
        *,
        budget: str = "low",
        context: str | None = None,
        tags: list[str] | None = None,
    ) -> MemoryOperationResult: ...

    async def list_memories(
        self,
        bank_id: str,
        *,
        limit: int = 50,
        search_query: str | None = None,
    ) -> MemoryOperationResult: ...

    async def delete_bank(self, bank_id: str) -> MemoryOperationResult: ...
