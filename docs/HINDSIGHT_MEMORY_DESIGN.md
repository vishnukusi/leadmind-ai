# Hindsight Persistent Memory Design

> **Integration verification**: The adapter and live test scenario were previously tested against **Hindsight Cloud `v1.3.0`** (`https://api.hindsight.vectorize.io`) with official SDK **`hindsight-client==1.3.2`**. The current Render staging service is not yet connected: `HINDSIGHT_ENABLED` is disabled there and the Hindsight API URL/key are not configured. Do not treat staging memory as live until credentials are configured and the health check plus retain/recall/reflect scenario pass.

## Why Hindsight Matters Alongside PostgreSQL
LeadMind AI separates authoritative state from episodic conversational memory:
- **PostgreSQL 16 (Authoritative System of Record)**: Stores structured lead columns (`bedrooms`, `budget_max_inr`, `preferred_location`), immutable `lead_requirement_history`, consent/opt-out flags, follow-up tasks, appointments, properties, handoffs, and audit events.
- **Hindsight Cloud `v1.3.0` (Persistent Contextual Memory)**: Retains evolving natural-language facts, observations, promises made, channel preferences, objections, and visit discussions across separate sessions, then synthesizes them via `recall` and `reflect`.

*Neither replaces the other.* Memory recalls never silently overwrite structured PostgreSQL columns without Pydantic validation and an immutable `lead_requirement_history` entry.

## Verified SDK Methods (`hindsight-client==1.3.2`)
Adapter: `backend/app/memory/hindsight_client.py` (`HindsightMemoryProvider`):
- `aget_version()` — powers real `/api/v1/health` and UI status pills (`v1.3.0`).
- `acreate_bank(bank_id, name, mission, retain_mission, enable_observations=True)` — initializes isolated prospect banks with real estate extraction missions.
- `aretain(bank_id, content, timestamp, context, document_id, metadata, tags, update_mode, retain_async=False)` — persists durable buyer facts synchronously.
- `arecall(bank_id, query, budget, max_tokens, tags, prefer_observations=True)` — retrieves relevant episodic context across sessions.
- `areflect(bank_id, query, budget, context, tags, include_facts=True)` — synthesizes advisor-ready buying summaries rendered cleanly with `<SafeRichText structured />`.
- `alist_memories(bank_id, search_query, limit, state="valid")` — populates the `/memory` bank inspector.
- `adelete_bank(bank_id)` — admin/manager GDPR/deletion workflow audited in `memory_annotations` + `audit_events`.

## Strict Multi-Tenant & Prospect Isolation
Every prospect maps deterministically to a regex-validated Hindsight bank ID:
```text
org_{organization_id_hex}__lead_{lead_id_hex}
```
Every `aretain`, `arecall`, and `areflect` call also attaches `tags=["org:{org_id}", "lead:{lead_id}"]` after PostgreSQL verifies the caller's `organization_id` owns `lead_id`. Cross-prospect and cross-tenant isolation were verified both offline (`test_priya_memory_journey_and_isolation`) and live against Hindsight Cloud (`test_live_hindsight_retain_recall_reflect_isolation_and_delete`).

## Handling Empty Banks, Outdated Facts & Failures Honestly
- **Brand-New Prospects (HTTP 404 Bank Not Found)**: Hindsight Cloud `v1.3.0` returns `404 {"detail":"Bank '...' not found"}` before a lead's first `retain()`. `_is_bank_not_found()` maps *only* that exact message to `ok=True, status="success", items=[]` (`raw={"bank_exists": False}`), so uninitialized leads never display false outage warnings while misconfigured endpoints still fail honestly.
- **Outdated Facts & Corrections**: Human corrections on `/memory` store a `MemoryAnnotation` in PostgreSQL AND push a superseding `[CORRECTION ...]` document to Hindsight (`update_mode="replace"` when referencing an existing memory ID).
- **Telemetry & Outages**: Every operation writes a real `memory_operation_logs` row (`operation`, `status`, `result_count`, `duration_ms`, `error_message`). If Hindsight becomes unreachable, LeadMind AI reports `memory_used=false`, surfaces a visible warning banner, and never fabricates memories.

## Deployment Modes
- **Hindsight Cloud (requires environment configuration)**: Set `HINDSIGHT_ENABLED=true`, `HINDSIGHT_API_URL=https://api.hindsight.vectorize.io`, provide `HINDSIGHT_API_KEY` as a secret, and set `HINDSIGHT_TIMEOUT_SECONDS=45`. The current staging environment still needs these values configured before Hindsight can be enabled safely.
- **Self-Hosted Optional Blueprint**: `docker compose -f infrastructure/docker-compose.hindsight.yml up -d` (defaults to `qwen/qwen3.8-27b`, recommends >=2 GB RAM).
