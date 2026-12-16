from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import desc, func, select

from app.agents.orchestrator import AgentOrchestrator
from app.api.deps import AppSettings, CurrentUser, DBSession, require_roles
from app.core.exceptions import NotFoundError
from app.models import Conversation, Lead, Message, User
from app.schemas.conversation import (
    AgentTurnResultOut,
    ConversationCreate,
    ConversationDetailOut,
    ConversationOut,
    MemoryCompareRequest,
    MemoryCompareResponse,
    MessageOut,
    ProspectMessageRequest,
)
from app.services.lead_service import get_lead_for_org
from app.services.outbound_service import process_outbound_queue

router = APIRouter(prefix="/conversations", tags=["conversations"])


def _to_conv_out(db: DBSession, conv: Conversation, lead: Lead | None) -> ConversationOut:
    cnt = db.scalar(select(func.count(Message.id)).where(Message.conversation_id == conv.id)) or 0
    last_msg = db.scalar(
        select(Message.content)
        .where(Message.conversation_id == conv.id)
        .order_by(desc(Message.created_at))
        .limit(1)
    )
    dto = ConversationOut.model_validate(conv)
    dto.lead_name = lead.full_name if lead else None
    dto.lead_status = lead.status if lead else None
    dto.qualification_score = lead.qualification_score if lead else 0
    dto.message_count = int(cnt)
    dto.last_message_preview = last_msg[:120] if last_msg else None
    return dto


@router.get("", response_model=list[ConversationOut])
def list_conversations(
    user: CurrentUser,
    db: DBSession,
    lead_id: uuid.UUID | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
) -> list[ConversationOut]:
    stmt = select(Conversation).where(Conversation.organization_id == user.organization_id)
    if lead_id:
        stmt = stmt.where(Conversation.lead_id == lead_id)
    if status_filter:
        stmt = stmt.where(Conversation.status == status_filter)
    rows = db.scalars(
        stmt.order_by(desc(Conversation.last_message_at), desc(Conversation.created_at))
    ).all()
    lead_ids = {r.lead_id for r in rows}
    leads = (
        {
            ld.id: ld
            for ld in db.scalars(
                select(Lead).where(
                    Lead.organization_id == user.organization_id,
                    Lead.id.in_(lead_ids),
                )
            ).all()
        }
        if lead_ids
        else {}
    )
    return [_to_conv_out(db, r, leads.get(r.lead_id)) for r in rows]


@router.post("", response_model=ConversationOut, status_code=status.HTTP_201_CREATED)
def create_conversation(
    payload: ConversationCreate, user: CurrentUser, db: DBSession
) -> ConversationOut:
    lead = get_lead_for_org(db, user.organization_id, payload.lead_id)
    conv = Conversation(
        organization_id=user.organization_id,
        lead_id=lead.id,
        channel=payload.channel,
        status="open",
        subject=payload.subject or f"{lead.full_name} — {payload.channel.title()} enquiry",
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return _to_conv_out(db, conv, lead)


@router.get("/{conversation_id}", response_model=ConversationDetailOut)
def get_conversation(
    conversation_id: uuid.UUID, user: CurrentUser, db: DBSession
) -> ConversationDetailOut:
    conv = db.scalar(
        select(Conversation).where(
            Conversation.organization_id == user.organization_id,
            Conversation.id == conversation_id,
        )
    )
    if conv is None:
        raise NotFoundError("Conversation")
    lead = db.get(Lead, conv.lead_id)
    msgs = db.scalars(
        select(Message).where(Message.conversation_id == conv.id).order_by(Message.created_at.asc())
    ).all()
    base = _to_conv_out(db, conv, lead)
    return ConversationDetailOut(
        **base.model_dump(),
        messages=[MessageOut.model_validate(m) for m in msgs],
    )


@router.post("/{conversation_id}/messages", response_model=AgentTurnResultOut)
async def send_message(
    conversation_id: uuid.UUID,
    payload: ProspectMessageRequest,
    user: CurrentUser,
    db: DBSession,
    settings: AppSettings,
) -> AgentTurnResultOut:
    conv = db.scalar(
        select(Conversation).where(
            Conversation.organization_id == user.organization_id,
            Conversation.id == conversation_id,
        )
    )
    if conv is None:
        raise NotFoundError("Conversation")
    lead = get_lead_for_org(db, user.organization_id, conv.lead_id)
    orchestrator = AgentOrchestrator(settings=settings)
    result = await orchestrator.process_inbound_message(
        db,
        conversation=conv,
        lead=lead,
        raw_content=payload.content,
        memory_enabled=payload.memory_enabled,
        auto_reply=payload.auto_reply,
        sender_type=payload.sender_type,
        sender_name=user.full_name if payload.sender_type == "human_exec" else lead.full_name,
        external_message_id=payload.external_message_id,
        actor_user_id=user.id,
    )
    db.commit()
    return AgentTurnResultOut(
        inbound_message=MessageOut.model_validate(result["inbound_message"]),
        reply_message=(
            MessageOut.model_validate(result["reply_message"])
            if result["reply_message"] is not None
            else None
        ),
        extracted_updates=result["extracted_updates"],
        changed_requirements=result["changed_requirements"],
        recalled_memories=result["recalled_memories"],
        memory_status=result["memory_status"],
        memory_used=result["memory_used"],
        memory_error=result["memory_error"],
        ai_provider=result["ai_provider"],
        ai_model=result["ai_model"],
        ai_mode=result["ai_mode"],
        recommended_properties=result["recommended_properties"],
        followup_created_id=result["followup_created_id"],
        handoff_created_id=result["handoff_created_id"],
        qualification_score=result["qualification_score"],
        warnings=result["warnings"],
    )


@router.post("/leads/{lead_id}/compare", response_model=MemoryCompareResponse)
async def compare_memory(
    lead_id: uuid.UUID,
    payload: MemoryCompareRequest,
    user: CurrentUser,
    db: DBSession,
    settings: AppSettings,
) -> MemoryCompareResponse:
    lead = get_lead_for_org(db, user.organization_id, lead_id)
    orchestrator = AgentOrchestrator(settings=settings)
    comparison = await orchestrator.compare_memory_modes(db, lead=lead, message=payload.message)
    db.commit()
    return MemoryCompareResponse(**comparison)


@router.post("/outbound/process")
async def drain_outbound_queue(
    db: DBSession,
    settings: AppSettings,
    user: Annotated[User, Depends(require_roles("admin", "manager"))],
) -> dict[str, object]:
    return await process_outbound_queue(db, organization_id=user.organization_id, settings=settings)
