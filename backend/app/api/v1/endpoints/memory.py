from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc, select

from app.api.deps import AppSettings, CurrentUser, DBSession, require_roles
from app.memory.service import MemoryService
from app.models import LeadRequirementHistory, MemoryAnnotation, MemoryOperationLog, User
from app.schemas.domain import (
    MemoryCorrectionRequest,
    MemoryOperationLogOut,
    MemoryRecallRequest,
    MemoryRetainRequest,
)
from app.services.audit_service import log_audit_event
from app.services.lead_service import get_lead_for_org

router = APIRouter(prefix="/memory", tags=["memory"])


@router.get("/health")
async def memory_health(user: CurrentUser, settings: AppSettings) -> dict[str, object]:
    _ = user
    service = MemoryService(settings=settings)
    status_obj = await service.health()
    return {
        "configured": status_obj.configured,
        "enabled": status_obj.enabled,
        "reachable": status_obj.reachable,
        "status": status_obj.status,
        "endpoint": status_obj.endpoint,
        "version": status_obj.version,
        "error_message": status_obj.error_message,
    }


@router.get("/operations", response_model=list[MemoryOperationLogOut])
def list_memory_operations(
    user: CurrentUser,
    db: DBSession,
    lead_id: uuid.UUID | None = None,
    limit: int = Query(default=50, ge=1, le=200),
) -> list[MemoryOperationLogOut]:
    stmt = select(MemoryOperationLog).where(
        MemoryOperationLog.organization_id == user.organization_id
    )
    if lead_id:
        stmt = stmt.where(MemoryOperationLog.lead_id == lead_id)
    rows = db.scalars(stmt.order_by(desc(MemoryOperationLog.created_at)).limit(limit)).all()
    return [MemoryOperationLogOut.model_validate(r) for r in rows]


@router.get("/leads/{lead_id}/timeline")
async def get_lead_memory_timeline(
    lead_id: uuid.UUID,
    user: CurrentUser,
    db: DBSession,
    settings: AppSettings,
) -> dict[str, object]:
    lead = get_lead_for_org(db, user.organization_id, lead_id)
    service = MemoryService(settings=settings)
    hs_list = await service.list_prospect_memories(db, lead, limit=40)
    ops = db.scalars(
        select(MemoryOperationLog)
        .where(
            MemoryOperationLog.organization_id == user.organization_id,
            MemoryOperationLog.lead_id == lead.id,
        )
        .order_by(desc(MemoryOperationLog.created_at))
        .limit(30)
    ).all()
    annotations = db.scalars(
        select(MemoryAnnotation)
        .where(
            MemoryAnnotation.organization_id == user.organization_id,
            MemoryAnnotation.lead_id == lead.id,
        )
        .order_by(desc(MemoryAnnotation.created_at))
        .limit(30)
    ).all()
    changes = db.scalars(
        select(LeadRequirementHistory)
        .where(
            LeadRequirementHistory.organization_id == user.organization_id,
            LeadRequirementHistory.lead_id == lead.id,
        )
        .order_by(desc(LeadRequirementHistory.created_at))
        .limit(30)
    ).all()
    db.commit()
    return {
        "lead_id": str(lead.id),
        "prospect_name": lead.full_name,
        "bank_id": service.get_bank_id(lead),
        "hindsight_status": hs_list.status,
        "hindsight_error": hs_list.error_message,
        "memories": [
            {
                "id": it.memory_id,
                "text": it.text,
                "type": it.memory_type,
                "timestamp": it.timestamp,
                "document_id": it.document_id,
            }
            for it in hs_list.items
        ],
        "requirement_changes": [
            {
                "id": str(c.id),
                "field_name": c.field_name,
                "old_value": c.old_value,
                "new_value": c.new_value,
                "reason": c.reason,
                "changed_by": c.changed_by,
                "created_at": c.created_at.isoformat(),
            }
            for c in changes
        ],
        "annotations": [
            {
                "id": str(a.id),
                "action": a.action,
                "content": a.content,
                "external_memory_id": a.external_memory_id,
                "synced_to_hindsight": a.synced_to_hindsight,
                "sync_error": a.sync_error,
                "created_at": a.created_at.isoformat(),
            }
            for a in annotations
        ],
        "operations": [
            MemoryOperationLogOut.model_validate(o).model_dump(mode="json") for o in ops
        ],
    }


@router.post("/leads/{lead_id}/retain")
async def retain_memory(
    lead_id: uuid.UUID,
    payload: MemoryRetainRequest,
    user: CurrentUser,
    db: DBSession,
    settings: AppSettings,
) -> dict[str, object]:
    lead = get_lead_for_org(db, user.organization_id, lead_id)
    service = MemoryService(settings=settings)
    res = await service.retain_prospect_facts(
        db,
        lead,
        payload.content,
        context=payload.context,
        tags=payload.tags,
    )
    db.commit()
    return {
        "ok": res.ok,
        "status": res.status,
        "bank_id": res.bank_id,
        "memory_ids": res.memory_ids,
        "duration_ms": res.duration_ms,
        "error_message": res.error_message,
    }


@router.post("/leads/{lead_id}/recall")
async def recall_memory(
    lead_id: uuid.UUID,
    payload: MemoryRecallRequest,
    user: CurrentUser,
    db: DBSession,
    settings: AppSettings,
) -> dict[str, object]:
    lead = get_lead_for_org(db, user.organization_id, lead_id)
    service = MemoryService(settings=settings)
    res = await service.recall_prospect_context(db, lead, payload.query, budget=payload.budget)
    db.commit()
    return {
        "ok": res.ok,
        "status": res.status,
        "bank_id": res.bank_id,
        "duration_ms": res.duration_ms,
        "items": [
            {
                "id": it.memory_id,
                "text": it.text,
                "type": it.memory_type,
                "timestamp": it.timestamp,
                "score": it.score,
            }
            for it in res.items
        ],
        "error_message": res.error_message,
    }


@router.post("/leads/{lead_id}/reflect")
async def reflect_memory(
    lead_id: uuid.UUID,
    payload: MemoryRecallRequest,
    user: CurrentUser,
    db: DBSession,
    settings: AppSettings,
) -> dict[str, object]:
    lead = get_lead_for_org(db, user.organization_id, lead_id)
    service = MemoryService(settings=settings)
    res = await service.reflect_on_prospect(
        db,
        lead,
        payload.query,
        budget=payload.budget,
        context=f"Sales advisor review for {lead.full_name}",
    )
    db.commit()
    return {
        "ok": res.ok,
        "status": res.status,
        "bank_id": res.bank_id,
        "duration_ms": res.duration_ms,
        "reflection_text": res.reflection_text,
        "based_on": res.based_on,
        "error_message": res.error_message,
    }


@router.post("/leads/{lead_id}/corrections")
async def correct_memory(
    lead_id: uuid.UUID,
    payload: MemoryCorrectionRequest,
    user: CurrentUser,
    db: DBSession,
    settings: AppSettings,
) -> dict[str, object]:
    lead = get_lead_for_org(db, user.organization_id, lead_id)
    service = MemoryService(settings=settings)
    ann, res = await service.record_correction(
        db,
        lead,
        content=payload.content,
        actor_user_id=user.id,
        external_memory_id=payload.external_memory_id,
        action=payload.action,
    )
    log_audit_event(
        db,
        organization_id=user.organization_id,
        actor_user_id=user.id,
        actor_label=user.email,
        action="memory.corrected",
        entity_type="lead",
        entity_id=lead.id,
        details={"synced": res.ok, "status": res.status},
    )
    db.commit()
    return {
        "annotation_id": str(ann.id),
        "synced_to_hindsight": ann.synced_to_hindsight,
        "status": res.status,
        "error_message": res.error_message,
    }


@router.delete("/leads/{lead_id}/bank")
async def delete_memory_bank(
    lead_id: uuid.UUID,
    db: DBSession,
    settings: AppSettings,
    user: Annotated[User, Depends(require_roles("admin", "manager"))],
) -> dict[str, object]:
    lead = get_lead_for_org(db, user.organization_id, lead_id)
    service = MemoryService(settings=settings)
    ann, res = await service.delete_prospect_memory_bank(db, lead, actor_user_id=user.id)
    log_audit_event(
        db,
        organization_id=user.organization_id,
        actor_user_id=user.id,
        actor_label=user.email,
        action="memory.bank_deleted",
        entity_type="lead",
        entity_id=lead.id,
        details={"synced": res.ok, "status": res.status},
    )
    db.commit()
    return {
        "annotation_id": str(ann.id),
        "bank_id": res.bank_id,
        "deleted_in_hindsight": res.ok,
        "status": res.status,
        "error_message": res.error_message,
    }
