# Database Design — PostgreSQL 16 (Authoritative Store)

Managed via SQLAlchemy 2.x ORM (`backend/app/models/`) and Alembic migrations (`backend/alembic/versions/bcb12f9f42dc_initial_schema.py`).

PostgreSQL is the **authoritative transactional database**. Hindsight never replaces structured CRM storage.

## Core Entities (18 tables)
| Table | Purpose | Key Isolation / Constraints |
| --- | --- | --- |
| `organizations` | Multi-tenant root + follow-up policy JSON | Unique `slug` |
| `users` | Auth users (`admin`, `manager`, `sales_exec`) | Unique `(organization_id, email)` |
| `sales_executives` | Territory & capacity metadata linked to `users` | Unique `(organization_id, user_id)` |
| `lead_sources` | Website, Portal, Ads, WhatsApp, Manual, Referral | Unique `(organization_id, slug)` |
| `leads` | Current authoritative prospect profile & `memory_bank_id` | Indexed `(organization_id, status)`, `(organization_id, archived_at)` |
| `lead_requirement_history` | Immutable evolution log of budget/location/visit changes | Indexed `(organization_id, lead_id, created_at)` |
| `conversations` | Thread container per prospect & channel | Indexed `(organization_id, lead_id)` |
| `messages` | Full inbound/outbound history with AI & memory tags | Unique `(organization_id, external_message_id)` for deduplication |
| `properties` | Hyderabad demo catalogue with `last_verified_at` | Unique `(organization_id, code)` |
| `property_preferences` | Ranked lead↔property matches & scores | Unique `(organization_id, lead_id, property_id)` |
| `followup_tasks` | Scheduled/approval-gated tasks + retry/backoff state | Unique `(organization_id, idempotency_key)` |
| `appointments` | Site visit requests & confirmed slots | Indexed `(organization_id, scheduled_for)` |
| `handoffs` | Escalations + full salesperson `briefing_json` | Indexed `(organization_id, status, priority)` |
| `agent_activity_logs` | Every agent run, provider, tokens, latency, errors | Indexed `(organization_id, created_at)` |
| `memory_operation_logs` | Real Hindsight retain/recall/reflect/list/delete telemetry | Indexed `(lead_id, created_at)` |
| `memory_annotations` | Human corrections, suppressions, bank-wipe audit rows | Indexed `(organization_id, lead_id)` |
| `consent_records` | Per-channel opt-in / opt-out audit trail | Indexed `(organization_id, lead_id)` |
| `audit_events` | Immutable action audit log across CRM/auth/settings | Indexed `(organization_id, created_at)` |

## Verification
Verified on live PostgreSQL 16 (`leadmind-db` container):
- `alembic upgrade head` -> `alembic downgrade base` -> `alembic upgrade head` succeeded cleanly.
- `python -m app.db.seed` ran twice idempotently (`{'organizations': 1, 'executives': 5, 'properties': 7, 'leads': 9}`, second run `{'skipped_existing': 1}`).
