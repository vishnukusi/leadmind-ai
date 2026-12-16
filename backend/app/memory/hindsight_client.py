from __future__ import annotations

import asyncio
import time
from typing import Any

from hindsight_client import Hindsight

from app.core.config import Settings
from app.core.logging import get_logger
from app.memory.base import (
    MemoryHealthStatus,
    MemoryItem,
    MemoryOperationResult,
    validate_bank_id,
)

logger = get_logger(__name__)


def _is_bank_not_found(exc: Exception) -> bool:
    """Return True only when Hindsight specifically reports that a prospect's bank does not exist yet."""
    status = getattr(exc, "status", None)
    body = str(getattr(exc, "body", "") or exc).lower()
    return (type(exc).__name__ == "NotFoundException" or status == 404) and (
        "bank" in body and "not found" in body
    )


def _extract_attr_or_key(obj: Any, *names: str, default: Any = None) -> Any:
    for name in names:
        if isinstance(obj, dict) and name in obj:
            val = obj[name]
            if val is not None:
                return val
        elif hasattr(obj, name):
            val = getattr(obj, name)
            if val is not None:
                return val
    return default


class HindsightMemoryProvider:
    """Thin adapter around the official ``hindsight-client`` SDK (v1.3.x).

    Every failure is surfaced honestly with ``ok=False`` and a real error message.
    This class never fabricates memory responses.
    """

    def __init__(self, settings: Settings) -> None:
        self._enabled = settings.hindsight_enabled
        self._base_url = settings.hindsight_api_url.rstrip("/")
        self._api_key = settings.hindsight_api_key or None
        self._timeout = settings.hindsight_timeout_seconds

    def _build_client(self) -> Hindsight:
        return Hindsight(
            base_url=self._base_url,
            api_key=self._api_key,
            timeout=self._timeout,
        )

    async def health(self) -> MemoryHealthStatus:
        if not self._enabled:
            return MemoryHealthStatus(
                configured=bool(self._base_url),
                enabled=False,
                reachable=False,
                status="disabled",
                endpoint=self._base_url or None,
                error_message="Hindsight integration is disabled via HINDSIGHT_ENABLED=false.",
            )
        if not self._base_url:
            return MemoryHealthStatus(
                configured=False,
                enabled=True,
                reachable=False,
                status="unreachable",
                endpoint=None,
                error_message="HINDSIGHT_API_URL is not configured.",
            )
        client = self._build_client()
        try:
            resp = await asyncio.wait_for(client.aget_version(), timeout=min(self._timeout, 5.0))
            version = str(_extract_attr_or_key(resp, "api_version", "version", default="unknown"))
            return MemoryHealthStatus(
                configured=True,
                enabled=True,
                reachable=True,
                status="connected",
                endpoint=self._base_url,
                version=version,
            )
        except Exception as exc:
            return MemoryHealthStatus(
                configured=True,
                enabled=True,
                reachable=False,
                status="unreachable",
                endpoint=self._base_url,
                error_message=f"{type(exc).__name__}: {str(exc)[:240]}",
            )
        finally:
            await self._safe_close(client)

    async def ensure_bank(self, bank_id: str, prospect_name: str) -> None:
        validate_bank_id(bank_id)
        if not self._enabled or not self._base_url:
            return
        client = self._build_client()
        try:
            await asyncio.wait_for(
                client.acreate_bank(
                    bank_id=bank_id,
                    name=f"Prospect: {prospect_name[:80]}",
                    mission=(
                        "Track residential real estate buyer requirements, budget evolutions, "
                        "preferred locations, connectivity/amenity needs, promises made, "
                        "objections, communication preferences, and site-visit history."
                    ),
                    retain_mission=(
                        "Extract durable, factual buyer preferences, changed requirements, "
                        "pending commitments, objections, and visit scheduling details. "
                        "Avoid storing unnecessary sensitive personal identifiers."
                    ),
                    enable_observations=True,
                ),
                timeout=self._timeout,
            )
        except Exception as exc:
            # Bank may already exist; retain/recall will report any true connectivity error.
            logger.debug(
                "ensure_bank skipped or failed",
                extra={"extra_fields": {"bank_id": bank_id, "error": type(exc).__name__}},
            )
        finally:
            await self._safe_close(client)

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
    ) -> MemoryOperationResult:
        validate_bank_id(bank_id)
        if not self._enabled:
            return MemoryOperationResult(
                ok=False,
                status="disabled",
                bank_id=bank_id,
                operation="retain",
                error_message="Hindsight memory is disabled.",
            )
        started = time.perf_counter()
        client = self._build_client()
        try:
            resp = await asyncio.wait_for(
                client.aretain(
                    bank_id=bank_id,
                    content=content,
                    timestamp=timestamp,
                    context=context,
                    document_id=document_id,
                    metadata=metadata,
                    tags=tags,
                    update_mode=update_mode,
                    retain_async=False,
                ),
                timeout=self._timeout,
            )
            elapsed = int((time.perf_counter() - started) * 1000)
            items_count = _extract_attr_or_key(resp, "items_count", default=0)
            op_id = _extract_attr_or_key(resp, "operation_id", default=None)
            raw_ids = _extract_attr_or_key(resp, "memory_ids", default=[]) or []
            if op_id and not raw_ids:
                raw_ids = [str(op_id)]
            return MemoryOperationResult(
                ok=True,
                status="success",
                bank_id=bank_id,
                operation="retain",
                duration_ms=elapsed,
                memory_ids=[str(m) for m in raw_ids],
                raw={"items_count": items_count, "operation_id": str(op_id) if op_id else None},
            )
        except Exception as exc:
            return self._failure("retain", bank_id, started, exc)
        finally:
            await self._safe_close(client)

    async def recall(
        self,
        bank_id: str,
        query: str,
        *,
        budget: str = "mid",
        tags: list[str] | None = None,
        max_tokens: int = 2048,
    ) -> MemoryOperationResult:
        validate_bank_id(bank_id)
        if not self._enabled:
            return MemoryOperationResult(
                ok=False,
                status="disabled",
                bank_id=bank_id,
                operation="recall",
                error_message="Hindsight memory is disabled.",
            )
        started = time.perf_counter()
        client = self._build_client()
        try:
            resp = await asyncio.wait_for(
                client.arecall(
                    bank_id=bank_id,
                    query=query,
                    budget=budget,
                    max_tokens=max_tokens,
                    tags=tags,
                    prefer_observations=True,
                ),
                timeout=self._timeout,
            )
            elapsed = int((time.perf_counter() - started) * 1000)
            results = _extract_attr_or_key(resp, "results", default=[]) or []
            items: list[MemoryItem] = []
            for r in results:
                items.append(
                    MemoryItem(
                        memory_id=str(_extract_attr_or_key(r, "id", default="")) or None,
                        text=str(_extract_attr_or_key(r, "text", default="")),
                        memory_type=str(_extract_attr_or_key(r, "type", default="world")),
                        timestamp=(
                            str(
                                _extract_attr_or_key(
                                    r, "mentioned_at", "occurred_start", "timestamp"
                                )
                            )
                            if _extract_attr_or_key(
                                r, "mentioned_at", "occurred_start", "timestamp"
                            )
                            else None
                        ),
                        score=_extract_attr_or_key(r, "score"),
                        document_id=_extract_attr_or_key(r, "document_id"),
                        metadata=dict(_extract_attr_or_key(r, "metadata", default={}) or {}),
                    )
                )
            return MemoryOperationResult(
                ok=True,
                status="success",
                bank_id=bank_id,
                operation="recall",
                duration_ms=elapsed,
                items=items,
            )
        except Exception as exc:
            if _is_bank_not_found(exc):
                return MemoryOperationResult(
                    ok=True,
                    status="success",
                    bank_id=bank_id,
                    operation="recall",
                    duration_ms=int((time.perf_counter() - started) * 1000),
                    items=[],
                    raw={"bank_exists": False},
                )
            return self._failure("recall", bank_id, started, exc)
        finally:
            await self._safe_close(client)

    async def reflect(
        self,
        bank_id: str,
        query: str,
        *,
        budget: str = "low",
        context: str | None = None,
        tags: list[str] | None = None,
    ) -> MemoryOperationResult:
        validate_bank_id(bank_id)
        if not self._enabled:
            return MemoryOperationResult(
                ok=False,
                status="disabled",
                bank_id=bank_id,
                operation="reflect",
                error_message="Hindsight memory is disabled.",
            )
        started = time.perf_counter()
        client = self._build_client()
        try:
            resp = await asyncio.wait_for(
                client.areflect(
                    bank_id=bank_id,
                    query=query,
                    budget=budget,
                    context=context,
                    tags=tags,
                    include_facts=True,
                ),
                timeout=self._timeout,
            )
            elapsed = int((time.perf_counter() - started) * 1000)
            text = str(_extract_attr_or_key(resp, "text", default=""))
            raw_facts = _extract_attr_or_key(resp, "based_on", default=[]) or []
            based_on: list[dict[str, Any]] = []
            if isinstance(raw_facts, list):
                for f in raw_facts:
                    based_on.append(
                        {
                            "id": _extract_attr_or_key(f, "id"),
                            "text": _extract_attr_or_key(f, "text", default=str(f)),
                            "type": _extract_attr_or_key(f, "type"),
                        }
                    )
            elif hasattr(raw_facts, "to_dict"):
                based_on.append(raw_facts.to_dict())
            return MemoryOperationResult(
                ok=True,
                status="success",
                bank_id=bank_id,
                operation="reflect",
                duration_ms=elapsed,
                reflection_text=text,
                based_on=based_on,
            )
        except Exception as exc:
            if _is_bank_not_found(exc):
                return MemoryOperationResult(
                    ok=True,
                    status="success",
                    bank_id=bank_id,
                    operation="reflect",
                    duration_ms=int((time.perf_counter() - started) * 1000),
                    reflection_text="",
                    based_on=[],
                    raw={"bank_exists": False},
                )
            return self._failure("reflect", bank_id, started, exc)
        finally:
            await self._safe_close(client)

    async def list_memories(
        self,
        bank_id: str,
        *,
        limit: int = 50,
        search_query: str | None = None,
    ) -> MemoryOperationResult:
        validate_bank_id(bank_id)
        if not self._enabled:
            return MemoryOperationResult(
                ok=False,
                status="disabled",
                bank_id=bank_id,
                operation="list",
                error_message="Hindsight memory is disabled.",
            )
        started = time.perf_counter()
        client = self._build_client()
        try:
            resp = await asyncio.wait_for(
                client.alist_memories(
                    bank_id=bank_id,
                    search_query=search_query,
                    limit=limit,
                    state="valid",
                ),
                timeout=self._timeout,
            )
            elapsed = int((time.perf_counter() - started) * 1000)
            units = _extract_attr_or_key(resp, "items", "results", default=[]) or []
            items = [
                MemoryItem(
                    memory_id=str(_extract_attr_or_key(u, "id", default="")) or None,
                    text=str(_extract_attr_or_key(u, "text", default="")),
                    memory_type=str(_extract_attr_or_key(u, "fact_type", "type", default="world")),
                    timestamp=(
                        str(_extract_attr_or_key(u, "mentioned_at", "occurred_start", "date"))
                        if _extract_attr_or_key(u, "mentioned_at", "occurred_start", "date")
                        else None
                    ),
                    document_id=_extract_attr_or_key(u, "document_id"),
                )
                for u in units
            ]
            return MemoryOperationResult(
                ok=True,
                status="success",
                bank_id=bank_id,
                operation="list",
                duration_ms=elapsed,
                items=items,
            )
        except Exception as exc:
            if _is_bank_not_found(exc):
                return MemoryOperationResult(
                    ok=True,
                    status="success",
                    bank_id=bank_id,
                    operation="list",
                    duration_ms=int((time.perf_counter() - started) * 1000),
                    items=[],
                    raw={"bank_exists": False},
                )
            return self._failure("list", bank_id, started, exc)
        finally:
            await self._safe_close(client)

    async def delete_bank(self, bank_id: str) -> MemoryOperationResult:
        validate_bank_id(bank_id)
        if not self._enabled:
            return MemoryOperationResult(
                ok=False,
                status="disabled",
                bank_id=bank_id,
                operation="delete",
                error_message="Hindsight memory is disabled.",
            )
        started = time.perf_counter()
        client = self._build_client()
        try:
            await asyncio.wait_for(client.adelete_bank(bank_id=bank_id), timeout=self._timeout)
            elapsed = int((time.perf_counter() - started) * 1000)
            return MemoryOperationResult(
                ok=True,
                status="success",
                bank_id=bank_id,
                operation="delete",
                duration_ms=elapsed,
            )
        except Exception as exc:
            return self._failure("delete", bank_id, started, exc)
        finally:
            await self._safe_close(client)

    @staticmethod
    def _failure(
        operation: str, bank_id: str, started: float, exc: Exception
    ) -> MemoryOperationResult:
        elapsed = int((time.perf_counter() - started) * 1000)
        name = type(exc).__name__
        status = (
            "unavailable"
            if any(k in name.lower() for k in ("connect", "timeout", "clientconnector"))
            else "failed"
        )
        return MemoryOperationResult(
            ok=False,
            status=status,
            bank_id=bank_id,
            operation=operation,
            duration_ms=elapsed,
            error_message=f"{name}: {str(exc)[:300]}",
        )

    @staticmethod
    async def _safe_close(client: Hindsight) -> None:
        try:
            await client.aclose()
        except Exception as exc:
            logger.debug(
                "Hindsight client close failed",
                extra={"extra_fields": {"error": type(exc).__name__}},
            )
