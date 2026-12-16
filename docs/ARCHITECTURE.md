# LeadMind AI — System Architecture

## Architectural Style
Modular monolith (`backend/app`) paired with a separate Next.js App Router dashboard (`apps/web`), a polling background worker (`worker/worker.py`), PostgreSQL 16 (transactional system of record), and Hindsight (persistent contextual memory).

## Repository Layout
```text
leadmind-ai/
├── apps/web/               # Next.js TypeScript frontend
├── backend/
│   ├── alembic/            # Database migrations
│   ├── app/
│   │   ├── api/            # FastAPI routers & dependencies (no business logic)
│   │   ├── core/           # Config, DB session, JWT/RBAC, logging, errors, rate limits
│   │   ├── models/         # SQLAlchemy 2.x ORM entities
│   │   ├── schemas/        # Pydantic v2 request/response contracts
│   │   ├── repositories/   # Tenant-scoped DB data access layer
│   │   ├── services/       # Business logic, matching, follow-up, handoff, LLM, messaging
│   │   ├── agents/         # Controlled tool registry, safety guards, orchestrator
│   │   ├── memory/         # Hindsight adapter, bank isolation, operation logging
│   │   ├── db/             # Seed script (fictional UrbanNest Realty data)
│   │   └── main.py         # App factory & lifecycle
│   └── tests/              # Pytest unit, integration, security, reliability, E2E
├── worker/                 # Idempotent background follow-up scheduler/executor
├── infrastructure/         # Optional Hindsight compose & deployment blueprints
├── docs/                   # Living technical & demo documentation
└── scripts/                # Verification & helper scripts
```

## Non-Negotiable Rules
1. Frontend calls FastAPI REST `/api/v1` only — never PostgreSQL directly.
2. Route handlers stay thin; business logic lives in `services/` and `agents/`.
3. Every DB query is scoped by `organization_id` (tenant isolation).
4. Hindsight memory banks are isolated per `(organization_id, lead_id)` via `org_{org_id_hex}__lead_{lead_id_hex}`.
5. Structured facts belong in PostgreSQL; conversational/episodic context belongs in Hindsight.
6. The LLM has zero arbitrary SQL or code execution capability — all actions pass through validated Pydantic tools.
7. External AI failures never corrupt PostgreSQL records and never fabricate success responses.
