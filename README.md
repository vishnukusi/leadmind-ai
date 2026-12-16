# LeadMind AI

**AI-powered sales lead management and persistent-memory follow-up agent for residential real estate.**

> "We are not building a system that sends more follow-up messages. We are building a system that knows why, when and how to follow up with each individual prospect."

Built around **UrbanNest Realty** (clearly labeled **fictional demonstration data** for residential real estate in Hyderabad, India) with **Hindsight by Vectorize** as the persistent contextual memory layer and **PostgreSQL** as the authoritative transactional database.

## Status & Architecture

See [docs/PHASE_TRACKER.md](docs/PHASE_TRACKER.md) for current implementation progress and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full system design.

```text
Prospect / Dashboard (Next.js, React, TS, Tailwind, Recharts)
        │
        ▼ REST /api/v1 (JWT + RBAC + Tenant Isolation)
FastAPI Modular Monolith
        ├── PostgreSQL (SQLAlchemy 2.x + Alembic + Psycopg 3)
        └── Agent Orchestrator (controlled tools, safety guards)
                ├── LLM Provider Abstraction (Groq / OpenAI-compatible)
                ├── Hindsight Persistent Memory (hindsight-client)
                ├── Deterministic Property Matching Engine
                ├── Follow-up Decision Engine & Background Worker
                ├── Human Handoff Briefing Generator
                └── Messaging Adapter (Simulated + WhatsApp Cloud API)
```

## Quick Start (Local)

### Prerequisites
- Docker & Docker Compose (for PostgreSQL and optional Hindsight)
- Python 3.12+ (or `uv`)
- Node.js 20+ (and `npm` or `pnpm`)

### 1. Configure Environment
```bash
cp .env.example .env
```
Set your secrets (`SECRET_KEY`, `POSTGRES_PASSWORD`). Optionally set `LLM_API_KEY` (Groq) and `HINDSIGHT_API_URL` / `HINDSIGHT_API_KEY`.

### 2. Start PostgreSQL
```bash
docker compose up -d db
```
*(Optional: to run self-hosted Hindsight with Groq, see [infrastructure/docker-compose.hindsight.yml](infrastructure/docker-compose.hindsight.yml).)*

### 3. Run Backend & Migrations
```bash
cd backend
uv venv --python 3.12 .venv
source .venv/bin/activate
uv pip install -e ".[dev]"
alembic upgrade head
python -m app.db.seed
uvicorn app.main:app --reload --port 8000
```

### 4. Run Background Follow-up Worker
```bash
cd worker
python worker.py
```

### 5. Run Frontend
```bash
cd apps/web
npm install
npm run dev
```
Open `http://localhost:3000`. Default fictional demo accounts are documented in [docs/DEVELOPMENT_GUIDE.md](docs/DEVELOPMENT_GUIDE.md).

## Key Features
- **Persistent Memory (Hindsight)**: Per-tenant, per-prospect memory banks (`org-{org_id}__lead-{lead_id}`) using official `hindsight-client` (`aretain`, `arecall`, `areflect`). Real operation logs and honest degradation when Hindsight is unavailable.
- **Memory On vs Off Comparison**: Side-by-side endpoint and UI comparing stateless vs Hindsight-backed responses on Priya's and Arjun's journeys.
- **Authoritative CRM (PostgreSQL)**: Full lead lifecycle, requirement evolution history (never silently losing outdated budgets/locations), consent & opt-out records, audit events.
- **Deterministic Property Matching**: Grounded strictly in catalogued Hyderabad demo properties with exact vs approximate labels, budget delta explanations, and last-verified timestamps.
- **Intelligent Follow-up Engine**: Contact-frequency policies, opt-out compliance, promised-info triggers, human approval queue for drafts, idempotent worker retries.
- **Human Handoff**: Automatic escalation triggers (site visit, negotiation, complaint, low confidence, explicit request) with structured salesperson briefings.
- **Band AI Workflow**: Documented in [docs/DEVELOPMENT_GUIDE.md](docs/DEVELOPMENT_GUIDE.md).

## Documentation
- [Project Overview](docs/PROJECT_OVERVIEW.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Development Guide & Band AI](docs/DEVELOPMENT_GUIDE.md)
- [Database Design](docs/DATABASE_DESIGN.md)
- [API Reference](docs/API_REFERENCE.md)
- [Agent Design](docs/AGENT_DESIGN.md)
- [Hindsight Memory Design](docs/HINDSIGHT_MEMORY_DESIGN.md)
- [Security](docs/SECURITY.md)
- [Testing](docs/TESTING.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Phase Tracker](docs/PHASE_TRACKER.md)
- [Known Issues](docs/KNOWN_ISSUES.md)
- [Demo Script](docs/DEMO_SCRIPT.md)
