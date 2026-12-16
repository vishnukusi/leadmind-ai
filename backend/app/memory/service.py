from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.memory.base import (
    MemoryHealthStatus,
    MemoryOperationResult,
    MemoryProvider,
    build_prospect_bank_id,
)
from app.memory.hindsight_client import HindsightMemoryProvider
from app.models import Lead, MemoryAnnotation, MemoryOperationLog


class MemoryService:
    """Tenant- and prospect-isolated memory orchestration with real PostgreSQL audit logging."""

    def __init__(
        self,
        provider: MemoryProvider | None = None,
        settings: Settings | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._provider: MemoryProvider = provider or HindsightMemoryProvider(self._settings)

    def _log_op(
        self,
        db: Session,
        *,
        organization_id: uuid.UUID,
        lead_id: uuid.UUID | None,
        bank_id: str,
        operation: str,
        status: str,
        query_text: str | None = None,
        result_count: int = 0,
        duration_ms: int | None = None,
        error_message: str | None = None,
        metadata_json: dict[str, Any] | None = None,
    ) -> MemoryOperationLog:
        entry = MemoryOperationLog(
            organization_id=organization_id,
            lead_id=lead_id,
            bank_id=bank_id,
            operation=operation,
            status=status,
            query_text=query_text,
            result_count=result_count,
            duration_ms=duration_ms,
            error_message=error_message,
            metadata_json=metadata_json or {},
        )
        db.add(entry)
        db.flush()
        return entry

    def get_bank_id(self, lead: Lead) -> str:
        # Always verify bank ID matches strict tenant + prospect isolation format.
        expected = build_prospect_bank_id(lead.organization_id, lead.id)
        if lead.memory_bank_id != expected:
            lead.memory_bank_id = expected
        return expected

    async def health(self) -> MemoryHealthStatus:
        return await self._provider.health()

    async def retain_prospect_facts(
        self,
        db: Session,
        lead: Lead,
        facts_text: str,
        *,
        context: str,
        document_id: str | None = None,
        tags: list[str] | None = None,
        metadata: dict[str, str] | None = None,
        update_mode: str | None = None,
    ) -> MemoryOperationResult:
        bank_id = self.get_bank_id(lead)
        clean_tags = [f"org:{lead.organization_id}", f"lead:{lead.id}"]
        if tags:
            clean_tags.extend(tags)
        meta = {"org_id": str(lead.organization_id), "lead_id": str(lead.id)}
        if metadata:
            meta.update({k: str(v)[:200] for k, v in metadata.items()})

        await self._provider.ensure_bank(bank_id, lead.full_name)
        result = await self._provider.retain(
            bank_id,
            facts_text,
            context=context,
            document_id=document_id,
            timestamp=datetime.now(UTC).isoformat(),
            tags=clean_tags,
            metadata=meta,
            update_mode=update_mode,
        )
        self._log_op(
            db,
            organization_id=lead.organization_id,
            lead_id=lead.id,
            bank_id=bank_id,
            operation="retain",
            status=result.status,
            query_text=facts_text[:400],
            result_count=len(result.memory_ids) if result.ok else 0,
            duration_ms=result.duration_ms,
            error_message=result.error_message,
            metadata_json={"context": context, "document_id": document_id, "tags": clean_tags},
        )
        return result

    async def recall_prospect_context(
        self,
        db: Session,
        lead: Lead,
        query: str,
        *,
        budget: str | None = None,
        max_tokens: int = 2048,
    ) -> MemoryOperationResult:
        bank_id = self.get_bank_id(lead)
        tags = [f"org:{lead.organization_id}", f"lead:{lead.id}"]
        result = await self._provider.recall(
            bank_id,
            query,
            budget=budget or self._settings.hindsight_recall_budget,
            tags=tags,
            max_tokens=max_tokens,
        )
        self._log_op(
            db,
            organization_id=lead.organization_id,
            lead_id=lead.id,
            bank_id=bank_id,
            operation="recall",
            status=result.status,
            query_text=query[:400],
            result_count=len(result.items),
            duration_ms=result.duration_ms,
            error_message=result.error_message,
            metadata_json={"budget": budget or self._settings.hindsight_recall_budget},
        )
        return result

    async def reflect_on_prospect(
        self,
        db: Session,
        lead: Lead,
        query: str,
        *,
        context: str | None = None,
        budget: str | None = None,
    ) -> MemoryOperationResult:
        bank_id = self.get_bank_id(lead)
        tags = [f"org:{lead.organization_id}", f"lead:{lead.id}"]
        result = await self._provider.reflect(
            bank_id,
            query,
            budget=budget or self._settings.hindsight_reflect_budget,
            context=context,
            tags=tags,
        )
        self._log_op(
            db,
            organization_id=lead.organization_id,
            lead_id=lead.id,
            bank_id=bank_id,
            operation="reflect",
            status=result.status,
            query_text=query[:400],
            result_count=len(result.based_on),
            duration_ms=result.duration_ms,
            error_message=result.error_message,
            metadata_json={"budget": budget or self._settings.hindsight_reflect_budget},
        )
        return result

    async def list_prospect_memories(
        self,
        db: Session,
        lead: Lead,
        *,
        limit: int = 50,
        search_query: str | None = None,
    ) -> MemoryOperationResult:
        bank_id = self.get_bank_id(lead)
        result = await self._provider.list_memories(bank_id, limit=limit, search_query=search_query)
        self._log_op(
            db,
            organization_id=lead.organization_id,
            lead_id=lead.id,
            bank_id=bank_id,
            operation="list",
            status=result.status,
            query_text=search_query,
            result_count=len(result.items),
            duration_ms=result.duration_ms,
            error_message=result.error_message,
        )
        return result

    async def record_correction(
        self,
        db: Session,
        lead: Lead,
        *,
        content: str,
        actor_user_id: uuid.UUID | None,
        external_memory_id: str | None = None,
        action: str = "correction",
    ) -> tuple[MemoryAnnotation, MemoryOperationResult]:
        """Retain a superseding factual correction in Hindsight AND audit it in PostgreSQL."""
        bank_id = self.get_bank_id(lead)
        label = (
            f"[CORRECTION by sales team at {datetime.now(UTC).isoformat()}] "
            f"Supersedes earlier info{f' ({external_memory_id})' if external_memory_id else ''}: "
            f"{content}"
        )
        result = await self.retain_prospect_facts(
            db,
            lead,
            label,
            context="human_memory_correction",
            document_id=f"correction-{external_memory_id}" if external_memory_id else None,
            tags=["correction", "human_verified"],
            update_mode="replace" if external_memory_id else None,
        )
        ann = MemoryAnnotation(
            organization_id=lead.organization_id,
            lead_id=lead.id,
            bank_id=bank_id,
            external_memory_id=external_memory_id,
            action=action,
            content=content,
            created_by_user_id=actor_user_id,
            synced_to_hindsight=result.ok,
            sync_error=result.error_message,
        )
        db.add(ann)
        db.flush()
        return ann, result

    async def delete_prospect_memory_bank(
        self,
        db: Session,
        lead: Lead,
        *,
        actor_user_id: uuid.UUID | None,
        reason: str = "Requested deletion from AI Memory dashboard",
    ) -> tuple[MemoryAnnotation, MemoryOperationResult]:
        bank_id = self.get_bank_id(lead)
        result = await self._provider.delete_bank(bank_id)
        self._log_op(
            db,
            organization_id=lead.organization_id,
            lead_id=lead.id,
            bank_id=bank_id,
            operation="delete",
            status=result.status,
            query_text=reason,
            duration_ms=result.duration_ms,
            error_message=result.error_message,
        )
        ann = MemoryAnnotation(
            organization_id=lead.organization_id,
            lead_id=lead.id,
            bank_id=bank_id,
            action="bank_wipe",
            content=reason,
            created_by_user_id=actor_user_id,
            synced_to_hindsight=result.ok,
            sync_error=result.error_message,
        )
        db.add(ann)
        db.flush()
        return ann, result
