# Agent Design — LeadMind AI Orchestrator

Implemented in `backend/app/agents/`:
- `orchestrator.py` — 8-step turn pipeline
- `prompts.py` — System prompt & XML-delimited context fencing
- `safety.py` — Prompt-injection screening, opt-out detection, unauthorized commitment blocker
- `tools.py` — Strict Pydantic v2 `AgentDecisionSchema` + deterministic fallback extractor

## 8-Step Qualification Turn
1. Load authoritative prospect record from PostgreSQL (`organization_id`-scoped).
2. Check opt-out keywords FIRST (`STOP`, `unsubscribe`, `don't contact me`).
3. If `memory_enabled=True`, recall relevant context from Hindsight (`arecall`). On outage, log real failure in `memory_operation_logs` and proceed transparently with PostgreSQL only.
4. Retrieve deterministic grounded property matches from PostgreSQL catalogue (`property_matching_service.py`).
5. Call configured LLM provider (`groq`, `openai`, or OpenAI-compatible JSON endpoint) with timeout + exponential backoff. If no API key is set AND `ALLOW_DETERMINISTIC_FALLBACK=true`, invoke the visibly tagged `deterministic_fallback` extractor. If configured LLM fails and fallback is disabled, persist the inbound message safely and return `ai_mode="unavailable"`.
6. Validate output strictly with Pydantic, apply validated structured updates to PostgreSQL, and append every delta to `lead_requirement_history`.
7. Execute controlled actions: idempotent follow-up task (`requires_approval=True`), appointment request + human handoff briefing on site visit / negotiation / complaint / human request / confidence < 0.5.
8. Retain distilled durable facts (NOT raw chatter) into the prospect's isolated Hindsight bank (`aretain`).

## Grounding & Safety Guarantees
- Zero arbitrary SQL or code execution.
- Inbound prospect text fenced inside `<untrusted_prospect_message>`.
- Outbound filter blocks unverified discount, ROI, or unit reservation guarantees.
- Never invents property names, prices, availability, or possession dates.
