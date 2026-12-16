# LeadMind AI

**Memory-powered AI sales lead management and intelligent follow-up agent for residential real estate.**

> *"We are not building a system that sends more follow-up messages. We are building a system that knows why, when, and how to follow up with each individual prospect."*

Built around **UrbanNest Realty** (clearly labeled **fictional Hyderabad residential real estate demo data**) with **Hindsight Cloud `v1.3.0` by Vectorize** for persistent contextual memory, **Groq `qwen/qwen3.8-27b`** for structured LLM reasoning, and **PostgreSQL 16** as the authoritative transactional database.

## The Business Problem
High-intent residential real estate enquiries arrive across website forms, portals, ads, and WhatsApp. Without persistent memory:
1. Salespeople forget prior conversations and promised brochures/payment plans.
2. Prospects repeat their budget, bedrooms, and preferred locality on every follow-up.
3. Revised requirements (e.g., `Gachibowli → Kokapet`, `₹70L → ₹75L`) silently overwrite history or stay stale.
4. Hot leads ready for a site visit or negotiation are handed to humans without a usable briefing.

## Architecture (Modular Monolith)
```text
Prospect / Sales Dashboard (Next.js 15, React, TypeScript, Tailwind, Recharts)
        │  REST /api/v1 (JWT + HttpOnly Cookie + CSRF + RBAC + Tenant Isolation)
        ▼
FastAPI Modular Monolith (backend/app/)
        ├── PostgreSQL 16 (SQLAlchemy 2.x, Alembic, Psycopg 3) — System of Record
        │       18 tables incl. immutable lead_requirement_history & memory_operation_logs
        └── Agent Orchestrator (backend/app/agents/) — Validated Pydantic Tools Only
                ├── Hindsight Memory (hindsight-client==1.3.2, Cloud v1.3.0)
                │       Bank per prospect: org_{org_id_hex}__lead_{lead_id_hex}
                ├── LLM Provider Abstraction (Groq qwen/qwen3.8-27b, Retry-After 429)
                ├── Deterministic Property Matcher (grounded catalogue + INR deltas)
                ├── Follow-up Decision Engine & Worker (worker/worker.py)
                ├── Human Handoff Briefing Generator
                └── Messaging Adapter (Simulated inbox + Official WhatsApp HMAC webhook)
```
**Key architectural boundaries**: Frontend never touches PostgreSQL directly; every query is scoped by `organization_id`; LLM has zero arbitrary SQL/code execution; ungrounded property claims are flagged; Hindsight outages and LLM rate limits are surfaced honestly without fabricating memory recalls.

## Quick Start (Verified Demo Commands)
```bash
# 1. Start PostgreSQL 16 (does not reset existing data)
cd /Users/gunavishnu/.gemini/antigravity/scratch/leadmind-ai
docker compose up -d db

# 2. Configure .env (never commit .env!)
#    cp .env.example .env
#    Set SECRET_KEY, HINDSIGHT_API_URL=https://api.hindsight.vectorize.io,
#    HINDSIGHT_API_KEY, LLM_API_KEY (Groq), LLM_MODEL=qwen/qwen3.8-27b.
#    For strict live demos (no silent fallback on 429): ALLOW_DETERMINISTIC_FALLBACK=false

# 3. Migrate & idempotently seed UrbanNest Realty demo data (skips if already seeded)
cd backend
.venv/bin/alembic upgrade head
.venv/bin/python -m app.db.seed

# 4. Run FastAPI backend (port 8000)
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
```
In a second terminal, start the Next.js frontend:
```bash
cd /Users/gunavishnu/.gemini/antigravity/scratch/leadmind-ai/apps/web
npm run dev
```
*(Or production standalone mode: `npm run build && cp -r .next/static .next/standalone/.next/static && HOSTNAME=127.0.0.1 PORT=3000 node .next/standalone/server.js`.)*

Open `http://127.0.0.1:3000/login` and click **Fill Demo** (`admin@urbannest-demo.example.com` / `UrbanNestDemo!2026`).

## Pre-Demo Verification
```bash
# Check live PostgreSQL + Hindsight Cloud v1.3.0 + Groq health
curl -sS http://127.0.0.1:8000/api/v1/health | python3 -m json.tool

# Run deterministic offline verification (Ruff, PG16 pytest, ESLint, TS, build, Docker Compose)
./scripts/verify_all.sh

# Run live external integration test (auto-deletes its temporary Hindsight banks)
cd backend && .venv/bin/pytest -m live -v -s --tb=short
```

## Verified Capabilities vs Honest Limitations
| Area | Status | Notes |
| --- | --- | --- |
| **PostgreSQL CRM & Pipeline** | Verified (Live PG16) | 18 app tables, immutable `lead_requirement_history`, Kanban, soft-archive RBAC |
| **Hindsight Cloud `v1.3.0`** | Verified (Live) | `retain`, cross-session `recall`, `reflect`, `list_memories`, bank isolation, empty-bank 404 fix, `delete_bank` |
| **Groq `qwen/qwen3.8-27b`** | Verified (Live) | Qualification, grounding checks, prompt-injection refusal, HTTP 429 `Retry-After` backoff |
| **Strict No-Silent-Fallback Mode** | Verified (Live) | Local demo `.env` sets `ALLOW_DETERMINISTIC_FALLBACK=false` |
| **Safe Chat Formatting** | Verified (Playwright) | Pure-React `SafeRichText` renders `**bold**` & structured reflections without `dangerouslySetInnerHTML` |
| **Messaging Inbox** | Simulated (Labeled) | Standalone demo channel; WhatsApp webhook HMAC + dedup tested offline, Meta creds not connected (`KI-004`) |
| **Groq Free-Tier Rate Limit** | Known Limit (`KI-009`) | 1,000 OTPM (~2 full turns/min); space turns ~20–25s apart or upgrade Groq tier |
| **Remote GitHub Actions / Cloud** | Unverified (`KI-008`) | `gh` CLI not installed & cloud accounts not connected; verify Actions at repo URL |
| **Band AI Desktop** | External (`KI-005`) | Workflow documented in [docs/DEVELOPMENT_GUIDE.md](docs/DEVELOPMENT_GUIDE.md); app not installed locally |

## Documentation
- [Demo Script (60s + 3-min)](docs/DEMO_SCRIPT.md)
- [Hindsight Memory Design](docs/HINDSIGHT_MEMORY_DESIGN.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Known Issues & Limits](docs/KNOWN_ISSUES.md)
- [Testing Report](docs/TESTING.md)
- [Phase Tracker](docs/PHASE_TRACKER.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Security](docs/SECURITY.md)
- [Development Guide & Band AI](docs/DEVELOPMENT_GUIDE.md)
