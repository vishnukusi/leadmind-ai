# Hindsight Persistent Memory Design

## Verified SDK & API
- Package: `hindsight-client==1.3.2` (verified directly via PyPI and installed wheel introspection in `backend/.venv`).
- Adapter: `backend/app/memory/hindsight_client.py` (`HindsightMemoryProvider`).
- Methods used (exact verified async signatures):
  - `acreate_bank(bank_id, name, mission, retain_mission, enable_observations=True)`
  - `aretain(bank_id, content, timestamp, context, document_id, metadata, tags, update_mode, retain_async=False)`
  - `arecall(bank_id, query, budget, max_tokens, tags, prefer_observations=True)`
  - `areflect(bank_id, query, budget, context, tags, include_facts=True)`
  - `alist_memories(bank_id, search_query, limit, state="valid")`
  - `adelete_bank(bank_id)`
  - `aget_version()`

## Strict Multi-Tenant & Prospect Isolation
Every prospect receives a deterministic, regex-validated bank ID:
```text
org_{organization_id_hex}__lead_{lead_id_hex}
```
Additionally, every `aretain` / `arecall` / `areflect` call attaches `tags=["org:{org_id}", "lead:{lead_id}"]` and verifies ownership in PostgreSQL before any Hindsight request runs. Cross-prospect memory bleed is prevented architecturally and verified in automated tests (`test_priya_memory_journey_and_isolation`).

## Handling Outdated Facts & Corrections
- Structured CRM updates (e.g., Priya's budget ₹70L -> ₹75L) are NEVER silently overwritten solely from memory recalls. They are validated and appended to `lead_requirement_history`.
- Human corrections submitted on `/memory` record a `MemoryAnnotation` in PostgreSQL AND push a superseding `[CORRECTION ...]` document to Hindsight (`update_mode="replace"` when referencing an existing `external_memory_id`).
- Bank deletions require `admin` or `manager` role and persist an audit trail in `memory_annotations` + `audit_events`.

## Honest Failure Semantics
Every Hindsight call writes a `memory_operation_logs` row with `status` in `{success, failed, unavailable, disabled}`, real `duration_ms`, and `error_message`. When Hindsight is unreachable or disabled, LeadMind AI reports `memory_used=False`, displays a visible amber warning in the UI, and never fabricates recalled facts.

## Deployment Options
- **Hindsight Cloud**: Set `HINDSIGHT_ENABLED=true`, `HINDSIGHT_API_URL=https://api.hindsight.vectorize.io`, `HINDSIGHT_API_KEY=...`.
- **Self-Hosted (Groq-backed)**: Run `docker compose -f infrastructure/docker-compose.hindsight.yml up -d` (recommends 2 GB RAM for full image with bundled embeddings/reranker).
