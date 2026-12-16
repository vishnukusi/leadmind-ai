from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.agents.prompts import SYSTEM_PROMPT, build_user_prompt
from app.agents.safety import (
    detect_opt_out,
    find_ungrounded_property_claims,
    guard_outbound_reply,
    inspect_prospect_input,
)
from app.agents.tools import AgentDecisionSchema, build_deterministic_decision
from app.core.config import Settings, get_settings
from app.memory.service import MemoryService
from app.models import (
    AgentActivityLog,
    Appointment,
    ConsentRecord,
    Conversation,
    Lead,
    Message,
    Property,
)
from app.services.audit_service import log_audit_event
from app.services.followup_service import build_idempotency_key, create_followup_task
from app.services.handoff_service import create_handoff
from app.services.lead_service import compute_qualification_score, record_requirement_change
from app.services.llm.base import LLMProvider
from app.services.llm.factory import build_llm_provider
from app.services.outbound_service import enqueue_outbound_message
from app.services.property_matching_service import format_inr, match_properties_for_lead


class AgentOrchestrator:
    """Memory-powered sales qualification & follow-up orchestrator.

    Strict separation:
    - PostgreSQL holds authoritative structured CRM state.
    - Hindsight holds persistent conversational/episodic context.
    - Failures in Hindsight or the LLM never corrupt PG state or fake success.
    """

    def __init__(
        self,
        *,
        memory_service: MemoryService | None = None,
        llm_provider: LLMProvider | None = None,
        settings: Settings | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._memory = memory_service or MemoryService(settings=self._settings)
        self._llm = llm_provider or build_llm_provider(self._settings)

    async def process_inbound_message(
        self,
        db: Session,
        *,
        conversation: Conversation,
        lead: Lead,
        raw_content: str,
        memory_enabled: bool = True,
        auto_reply: bool = True,
        sender_type: str = "prospect",
        sender_name: str | None = None,
        external_message_id: str | None = None,
        actor_user_id: uuid.UUID | None = None,
    ) -> dict[str, Any]:
        cleaned, injection_suspected, injection_flags = inspect_prospect_input(raw_content)
        now = datetime.now(UTC)

        # Idempotent inbound deduplication when external_message_id is supplied
        if external_message_id:
            dup = db.scalar(
                select(Message).where(
                    Message.organization_id == lead.organization_id,
                    Message.external_message_id == external_message_id,
                )
            )
            if dup is not None:
                return {
                    "inbound_message": dup,
                    "reply_message": None,
                    "extracted_updates": {},
                    "changed_requirements": [],
                    "recalled_memories": [],
                    "memory_status": "skipped_duplicate",
                    "memory_used": False,
                    "memory_error": None,
                    "ai_provider": "deduplicated",
                    "ai_model": "none",
                    "ai_mode": "deduplicated",
                    "recommended_properties": [],
                    "followup_created_id": None,
                    "handoff_created_id": None,
                    "qualification_score": lead.qualification_score,
                    "warnings": ["Duplicate message ignored via external_message_id."],
                }

        inbound = Message(
            organization_id=lead.organization_id,
            conversation_id=conversation.id,
            lead_id=lead.id,
            direction="outbound" if sender_type == "human_exec" else "inbound",
            sender_type=sender_type,
            sender_name=sender_name
            or (lead.full_name if sender_type == "prospect" else "Sales Executive"),
            content=cleaned,
            channel=conversation.channel,
            external_message_id=external_message_id,
            delivery_status="delivered",
            metadata_json={
                "injection_suspected": injection_suspected,
                "injection_flags": injection_flags,
            },
        )
        db.add(inbound)
        conversation.last_message_at = now
        if sender_type == "prospect" and lead.status == "new":
            lead.status = "contacted"
        db.flush()

        # Human executive manual message: retain context if enabled, do not trigger AI auto-reply
        if sender_type == "human_exec" or not auto_reply:
            mem_status = "disabled_by_request"
            mem_err = None
            if memory_enabled:
                ret = await self._memory.retain_prospect_facts(
                    db,
                    lead,
                    f"Sales executive noted: {cleaned[:600]}",
                    context="human_sales_message",
                    document_id=f"msg-{inbound.id}",
                    tags=["human_exec"],
                )
                mem_status = ret.status
                mem_err = ret.error_message
            db.flush()
            return {
                "inbound_message": inbound,
                "reply_message": None,
                "extracted_updates": {},
                "changed_requirements": [],
                "recalled_memories": [],
                "memory_status": mem_status,
                "memory_used": False,
                "memory_error": mem_err,
                "ai_provider": "manual",
                "ai_model": "none",
                "ai_mode": "manual",
                "recommended_properties": [],
                "followup_created_id": None,
                "handoff_created_id": None,
                "qualification_score": lead.qualification_score,
                "warnings": [],
            }

        # Opt-out compliance check FIRST
        if detect_opt_out(cleaned):
            lead.opted_out = True
            lead.opted_out_at = now
            db.add(
                ConsentRecord(
                    organization_id=lead.organization_id,
                    lead_id=lead.id,
                    channel=conversation.channel,
                    consent_type="sales_followup",
                    granted=False,
                    source="inbound_opt_out",
                    notes=cleaned[:250],
                )
            )
            ack = Message(
                organization_id=lead.organization_id,
                conversation_id=conversation.id,
                lead_id=lead.id,
                direction="outbound",
                sender_type="ai_agent",
                sender_name="LeadMind AI",
                content=(
                    "Understood — we have recorded your opt-out preference and paused all "
                    "automated follow-ups. Reach out anytime if you'd like to resume."
                ),
                channel=conversation.channel,
                delivery_status="simulated" if conversation.channel == "simulated" else "queued",
                ai_provider="policy_guard",
                ai_model="opt_out_handler",
                memory_used=False,
            )
            db.add(ack)
            db.flush()
            if conversation.channel == "whatsapp":
                enqueue_outbound_message(
                    db,
                    message=ack,
                    lead=lead,
                    is_opt_out_ack=True,
                    settings=self._settings,
                )
            log_audit_event(
                db,
                organization_id=lead.organization_id,
                actor_user_id=actor_user_id,
                actor_label="prospect",
                action="lead.opted_out",
                entity_type="lead",
                entity_id=lead.id,
            )
            db.flush()
            return {
                "inbound_message": inbound,
                "reply_message": ack,
                "extracted_updates": {"opted_out": True},
                "changed_requirements": [],
                "recalled_memories": [],
                "memory_status": "skipped_opt_out",
                "memory_used": False,
                "memory_error": None,
                "ai_provider": "policy_guard",
                "ai_model": "opt_out_handler",
                "ai_mode": "policy_guard",
                "recommended_properties": [],
                "followup_created_id": None,
                "handoff_created_id": None,
                "qualification_score": lead.qualification_score,
                "warnings": ["Prospect opted out; automated follow-ups paused."],
            }

        warnings: list[str] = []
        if injection_suspected:
            warnings.append("Suspicious prompt-injection phrasing flagged and fenced.")

        # Step 2: Recall context from Hindsight (never fabricate success!)
        recalled_items: list[dict[str, Any]] = []
        reflection_text: str | None = None
        memory_status = "disabled_by_request"
        memory_used = False
        memory_error: str | None = None
        if memory_enabled:
            rec = await self._memory.recall_prospect_context(
                db,
                lead,
                f"Requirements, budget changes, preferences, promises, and visit history for: {cleaned[:250]}",
            )
            memory_status = rec.status
            if rec.ok:
                memory_used = True
                recalled_items = [
                    {
                        "id": it.memory_id,
                        "text": it.text,
                        "type": it.memory_type,
                        "timestamp": it.timestamp,
                        "score": it.score,
                    }
                    for it in rec.items
                ]
            else:
                memory_error = rec.error_message
                warnings.append(
                    f"Hindsight memory unavailable ({rec.status}): responding using PostgreSQL records only."
                )

        # Recent persisted turns
        recent_rows = list(
            db.scalars(
                select(Message)
                .where(Message.conversation_id == conversation.id, Message.id != inbound.id)
                .order_by(desc(Message.created_at))
                .limit(6)
            ).all()
        )
        recent_rows.reverse()
        recent_history = [
            {"sender": m.sender_type, "content": m.content[:300]} for m in recent_rows
        ]

        # Step 4: Grounded property matches (pre-extraction for context)
        pre_matches = match_properties_for_lead(db, lead, limit=4)

        # Step 5: LLM inference (or honestly tagged deterministic fallback / error)
        decision: AgentDecisionSchema | None = None
        ai_provider = self._llm.provider_name
        ai_model = self._llm.model_name
        ai_mode = "llm"
        prompt_tokens: int | None = None
        completion_tokens: int | None = None
        latency_ms: int | None = None
        llm_error: str | None = None

        if self._llm.is_configured():
            user_prompt = build_user_prompt(
                lead=lead,
                message=cleaned,
                memory_enabled=memory_enabled,
                recalled_memories=recalled_items,
                reflection_summary=reflection_text,
                matches=pre_matches,
                recent_history=recent_history,
            )
            llm_resp = await self._llm.complete_json(
                system_prompt=SYSTEM_PROMPT,
                user_prompt=user_prompt,
            )
            prompt_tokens = llm_resp.prompt_tokens
            completion_tokens = llm_resp.completion_tokens
            latency_ms = llm_resp.latency_ms
            if llm_resp.ok and llm_resp.parsed_json is not None:
                try:
                    decision = AgentDecisionSchema.model_validate(llm_resp.parsed_json)
                    ai_provider = llm_resp.provider
                    ai_model = llm_resp.model
                except Exception as val_exc:
                    llm_error = f"LLM output failed schema validation: {val_exc}"
            else:
                llm_error = llm_resp.error_message

            if decision is None:
                warnings.append(f"LLM provider failure: {llm_error}")
                db.add(
                    AgentActivityLog(
                        organization_id=lead.organization_id,
                        lead_id=lead.id,
                        conversation_id=conversation.id,
                        action_type="llm_error",
                        summary="LLM inference failed; customer message safely persisted.",
                        provider=ai_provider,
                        model=ai_model,
                        prompt_tokens=prompt_tokens,
                        completion_tokens=completion_tokens,
                        latency_ms=latency_ms,
                        memory_used=memory_used,
                        status="failed",
                        error_detail=llm_error,
                    )
                )
                if not self._settings.allow_deterministic_fallback:
                    return {
                        "inbound_message": inbound,
                        "reply_message": None,
                        "extracted_updates": {},
                        "changed_requirements": [],
                        "recalled_memories": recalled_items,
                        "memory_status": memory_status,
                        "memory_used": memory_used,
                        "memory_error": memory_error,
                        "ai_provider": ai_provider,
                        "ai_model": ai_model,
                        "ai_mode": "unavailable",
                        "recommended_properties": [m.to_summary_dict() for m in pre_matches[:3]],
                        "followup_created_id": None,
                        "handoff_created_id": None,
                        "qualification_score": lead.qualification_score,
                        "warnings": warnings,
                    }
                ai_mode = "deterministic_fallback"
                ai_provider = "deterministic_fallback"
                ai_model = "rule_extractor_v1"
        else:
            if not self._settings.allow_deterministic_fallback:
                warnings.append("No LLM API key configured and deterministic fallback disabled.")
                return {
                    "inbound_message": inbound,
                    "reply_message": None,
                    "extracted_updates": {},
                    "changed_requirements": [],
                    "recalled_memories": recalled_items,
                    "memory_status": memory_status,
                    "memory_used": memory_used,
                    "memory_error": memory_error,
                    "ai_provider": "disabled",
                    "ai_model": "none",
                    "ai_mode": "unavailable",
                    "recommended_properties": [m.to_summary_dict() for m in pre_matches[:3]],
                    "followup_created_id": None,
                    "handoff_created_id": None,
                    "qualification_score": lead.qualification_score,
                    "warnings": warnings,
                }
            ai_mode = "deterministic_fallback"
            ai_provider = "deterministic_fallback"
            ai_model = "rule_extractor_v1"

        # Snapshot prior structured values BEFORE mutating lead so change notes remain accurate
        prior_snapshot = {
            "budget_max_inr": lead.budget_max_inr,
            "preferred_location": lead.preferred_location,
            "site_visit_interest": lead.site_visit_interest,
        }

        if decision is None:
            decision = build_deterministic_decision(
                lead=lead,
                message=cleaned,
                recalled_memories=recalled_items,
                matches=pre_matches,
                memory_enabled=memory_enabled,
                injection_suspected=injection_suspected,
                prior_snapshot=prior_snapshot,
            )

        # Step 6: Validate & apply structured requirement updates to PostgreSQL (preserving history!)
        ext = decision.extracted
        extracted_updates: dict[str, Any] = {}
        changed_reqs: list[dict[str, Any]] = []

        def _apply_field(field: str, new_val: Any) -> None:
            if new_val is None or new_val == [] or new_val == "":
                return
            old_val = getattr(lead, field)
            if old_val == new_val:
                return
            setattr(lead, field, new_val)
            extracted_updates[field] = new_val
            rec_entry = record_requirement_change(
                db,
                lead,
                field_name=field,
                old_value=old_val,
                new_value=new_val,
                reason=f"Extracted from conversation ({ai_mode})",
                changed_by=f"agent:{ai_provider}",
                source_message_id=inbound.id,
            )
            if rec_entry is not None:
                changed_reqs.append({"field": field, "old": old_val, "new": new_val})

        _apply_field("property_type", ext.property_type)
        _apply_field("bedrooms", ext.bedrooms)
        _apply_field("preferred_location", ext.preferred_location)
        _apply_field("budget_min_inr", ext.budget_min_inr)
        _apply_field("budget_max_inr", ext.budget_max_inr)
        _apply_field("purchase_timeline", ext.purchase_timeline)
        if ext.amenities:
            merged_amenities = sorted(set((lead.amenities_json or []) + ext.amenities))
            _apply_field("amenities_json", merged_amenities)
        _apply_field("connectivity_preferences", ext.connectivity_preferences)
        _apply_field("preferred_channel", ext.preferred_channel)
        _apply_field("site_visit_interest", ext.site_visit_interest)

        lead.qualification_score = compute_qualification_score(lead)
        if lead.qualification_score >= 60 and lead.status in ("new", "contacted"):
            lead.status = "qualified"

        # Refresh property recommendations with newly extracted requirements!
        matches = match_properties_for_lead(db, lead, limit=4, persist_recommendations=True)

        # If fallback mode and requirements changed on this turn, regenerate reply using updated matches
        if (
            ai_mode == "deterministic_fallback"
            and changed_reqs
            and any(
                k in cleaned.lower()
                for k in ("property", "properties", "option", "available", "suggest", "show")
            )
        ):
            decision = build_deterministic_decision(
                lead=lead,
                message=cleaned,
                recalled_memories=recalled_items,
                matches=matches,
                memory_enabled=memory_enabled,
                injection_suspected=injection_suspected,
                prior_snapshot=prior_snapshot,
            )

        safe_reply, was_guarded = guard_outbound_reply(decision.reply)
        if was_guarded:
            warnings.append(
                "Outbound safety filter blocked an unauthorized pricing/availability commitment."
            )

        if ai_mode == "llm":
            catalogue_names = list(
                db.scalars(
                    select(Property.name).where(Property.organization_id == lead.organization_id)
                ).all()
            )
            ungrounded = find_ungrounded_property_claims(safe_reply, catalogue_names)
            if ungrounded:
                warnings.append(
                    f"LLM mentioned unverified property name(s) not in catalogue: {', '.join(ungrounded)}."
                )
                safe_reply = (
                    f"{safe_reply}\n\n"
                    "[Note: Mentioned property details not present in our verified demo catalogue "
                    "must be confirmed by a human advisor before proceeding.]"
                )

        reply_msg = Message(
            organization_id=lead.organization_id,
            conversation_id=conversation.id,
            lead_id=lead.id,
            direction="outbound",
            sender_type="ai_agent",
            sender_name="LeadMind AI",
            content=safe_reply,
            channel=conversation.channel,
            delivery_status="simulated" if conversation.channel == "simulated" else "queued",
            ai_provider=ai_provider,
            ai_model=ai_model,
            memory_used=memory_used,
            metadata_json={
                "ai_mode": ai_mode,
                "memory_status": memory_status,
                "recalled_count": len(recalled_items),
                "confidence": decision.confidence,
                "safety_guarded": was_guarded,
            },
        )
        db.add(reply_msg)
        db.flush()
        if conversation.channel == "whatsapp":
            enqueue_outbound_message(
                db,
                message=reply_msg,
                lead=lead,
                settings=self._settings,
            )
        conversation.last_message_at = now
        lead.last_contacted_at = now

        # Step 7: Controlled follow-up & handoff triggers
        followup_id: uuid.UUID | None = None
        if decision.followup.should_create and decision.followup.title:
            sched = now + timedelta(hours=decision.followup.delay_hours)
            idem = build_idempotency_key(
                lead.id, decision.followup.task_type, now.strftime("%Y-%m-%d"), str(inbound.id)[:8]
            )
            task, _ = create_followup_task(
                db,
                organization_id=lead.organization_id,
                lead=lead,
                title=decision.followup.title,
                reason=decision.followup.reason or "Agent-recommended follow-up",
                scheduled_for=sched,
                task_type=decision.followup.task_type,
                suggested_message=decision.followup.suggested_message,
                channel=lead.preferred_channel,
                priority=decision.followup.priority,
                requires_approval=True,
                conversation_id=conversation.id,
                idempotency_key=idem,
                decision_context={
                    "source_message_id": str(inbound.id),
                    "memory_used": memory_used,
                    "promises": decision.promises_made,
                },
            )
            followup_id = task.id

        handoff_id: uuid.UUID | None = None
        should_escalate = decision.handoff.should_escalate or decision.confidence < 0.5
        if should_escalate:
            if decision.handoff.trigger_type == "site_visit_request":
                appt_notes = ext.site_visit_interest or cleaned[:240]
                recent_dup_appt = db.scalar(
                    select(Appointment).where(
                        Appointment.organization_id == lead.organization_id,
                        Appointment.lead_id == lead.id,
                        Appointment.status == "requested",
                        Appointment.notes == appt_notes,
                        Appointment.created_at >= now - timedelta(minutes=10),
                    )
                )
                if recent_dup_appt is None:
                    appt_time = now + timedelta(days=2)
                    db.add(
                        Appointment(
                            organization_id=lead.organization_id,
                            lead_id=lead.id,
                            property_id=matches[0].property.id if matches else None,
                            assigned_exec_id=lead.assigned_exec_id,
                            title=f"Site visit request — {lead.full_name}",
                            scheduled_for=appt_time,
                            status="requested",
                            channel="site_visit",
                            notes=appt_notes,
                        )
                    )
                if lead.status not in ("negotiation", "converted"):
                    lead.status = "visit_scheduled"

            handoff = create_handoff(
                db,
                lead=lead,
                trigger_type=decision.handoff.trigger_type
                if decision.handoff.should_escalate
                else "low_confidence",
                trigger_reason=decision.handoff.trigger_reason
                or "Agent confidence below escalation threshold.",
                priority=decision.handoff.priority,
                conversation_id=conversation.id,
                recalled_memories=recalled_items,
                pending_promises=decision.promises_made,
                objections=decision.objections,
            )
            handoff_id = handoff.id
            conversation.status = "handed_off"

        # Step 8: Retain distilled durable facts into Hindsight
        if memory_enabled:
            distilled_parts = list(decision.memory_facts_to_retain)
            for ch in changed_reqs:
                old_disp = format_inr(ch["old"]) if "budget" in ch["field"] else ch["old"]
                new_disp = format_inr(ch["new"]) if "budget" in ch["field"] else ch["new"]
                distilled_parts.append(f"Changed {ch['field']} from {old_disp} to {new_disp}.")
            for p in decision.promises_made:
                distilled_parts.append(f"Pending promise: {p}.")
            for ob in decision.objections:
                distilled_parts.append(f"Objection raised: {ob}.")
            if distilled_parts:
                ret = await self._memory.retain_prospect_facts(
                    db,
                    lead,
                    " ".join(distilled_parts),
                    context="prospect_conversation_turn",
                    document_id=f"turn-{inbound.id}",
                    tags=[
                        conversation.channel,
                        "qualified" if lead.qualification_score >= 60 else "qualifying",
                    ],
                )
                if not ret.ok and memory_error is None:
                    memory_status = ret.status
                    memory_error = ret.error_message
                    warnings.append(f"New facts could not be retained in Hindsight ({ret.status}).")

        db.add(
            AgentActivityLog(
                organization_id=lead.organization_id,
                lead_id=lead.id,
                conversation_id=conversation.id,
                action_type="qualify_and_reply",
                summary=(
                    f"Processed message ({ai_mode}); "
                    f"{len(changed_reqs)} requirement change(s); "
                    f"memory={memory_status}; handoff={'yes' if handoff_id else 'no'}."
                ),
                provider=ai_provider,
                model=ai_model,
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                latency_ms=latency_ms,
                memory_used=memory_used,
                status="success",
                payload_json={
                    "changed_requirements": changed_reqs,
                    "memory_status": memory_status,
                    "confidence": decision.confidence,
                    "followup_created": bool(followup_id),
                    "handoff_created": bool(handoff_id),
                },
            )
        )
        db.flush()

        return {
            "inbound_message": inbound,
            "reply_message": reply_msg,
            "extracted_updates": extracted_updates,
            "changed_requirements": changed_reqs,
            "recalled_memories": recalled_items,
            "memory_status": memory_status,
            "memory_used": memory_used,
            "memory_error": memory_error,
            "ai_provider": ai_provider,
            "ai_model": ai_model,
            "ai_mode": ai_mode,
            "recommended_properties": [m.to_summary_dict() for m in matches[:4]],
            "followup_created_id": followup_id,
            "handoff_created_id": handoff_id,
            "qualification_score": lead.qualification_score,
            "warnings": warnings,
        }

    async def compare_memory_modes(
        self,
        db: Session,
        *,
        lead: Lead,
        message: str,
    ) -> dict[str, Any]:
        """Dry-run side-by-side comparison: memory-enabled vs memory-disabled (no DB mutation)."""
        cleaned, injection_suspected, _ = inspect_prospect_input(message)
        rec = await self._memory.recall_prospect_context(
            db,
            lead,
            f"Previous requirements, preferences, budget changes, and visits for {cleaned[:200]}",
        )
        recalled_items = (
            [
                {"id": i.memory_id, "text": i.text, "type": i.memory_type, "timestamp": i.timestamp}
                for i in rec.items
            ]
            if rec.ok
            else []
        )
        matches_with_mem = match_properties_for_lead(db, lead, limit=3)

        # Create a blank ephemeral Lead clone so memory-disabled path sees zero prior requirements
        blank_lead = Lead(
            organization_id=lead.organization_id,
            full_name=lead.full_name,
            preferred_channel="whatsapp",
            memory_bank_id=lead.memory_bank_id,
            amenities_json=[],
            secondary_locations_json=[],
        )

        # Compute deterministic OR LLM replies without persisting
        on_decision = build_deterministic_decision(
            lead=lead,
            message=cleaned,
            recalled_memories=recalled_items,
            matches=matches_with_mem,
            memory_enabled=True,
            injection_suspected=injection_suspected,
        )
        off_decision = build_deterministic_decision(
            lead=blank_lead,
            message=cleaned,
            recalled_memories=[],
            matches=[],
            memory_enabled=False,
            injection_suspected=injection_suspected,
        )

        notes: list[str] = []
        if lead.bedrooms or lead.preferred_location or lead.budget_max_inr:
            notes.append(
                f"With memory, the agent retains structured profile context "
                f"({lead.bedrooms or '?'} BHK, {lead.preferred_location or 'unspecified area'}, "
                f"{format_inr(lead.budget_max_inr)})."
            )
        if rec.ok and recalled_items:
            notes.append(f"Hindsight recalled {len(recalled_items)} contextual memory item(s).")
        else:
            notes.append(
                f"Hindsight status is '{rec.status}' — comparison shows PostgreSQL profile context vs stateless reply without fabricating Hindsight recalls."
            )
        if on_decision.reply != off_decision.reply:
            notes.append(
                "Without memory, the agent repeats discovery questions and misses budget/area continuity."
            )

        return {
            "lead_id": lead.id,
            "prospect_name": lead.full_name,
            "message": cleaned,
            "memory_enabled": {
                "reply": on_decision.reply,
                "known_context": {
                    "bedrooms": lead.bedrooms,
                    "preferred_location": lead.preferred_location,
                    "budget": format_inr(lead.budget_max_inr),
                    "preferred_channel": lead.preferred_channel,
                    "site_visit_interest": lead.site_visit_interest,
                },
                "hindsight_recalled": recalled_items,
                "hindsight_status": rec.status,
                "matched_properties": [m.to_summary_dict() for m in matches_with_mem],
                "ai_mode": "deterministic_comparison",
            },
            "memory_disabled": {
                "reply": off_decision.reply,
                "known_context": {},
                "hindsight_recalled": [],
                "hindsight_status": "disabled",
                "matched_properties": [],
                "ai_mode": "deterministic_comparison",
            },
            "hindsight_status": rec.status,
            "comparison_notes": notes,
        }
