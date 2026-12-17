# LeadMind AI

<p align="center">
  <strong>Remember every buyer. Understand every change. Never lose the next step.</strong>
</p>
<p align="center">A persistent-memory AI sales assistant for residential real-estate teams.</p>
<p align="center">
  <a href="https://github.com/vishnukusi/leadmind-ai/actions">CI</a> ·
  <a href="docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="docs/DEMO_SCRIPT.md">Demo script</a> ·
  <a href="docs/HACKATHON_SUBMISSION.md">Hackathon submission pack</a>
</p>

---

## The problem

Real-estate sales are relationship-driven, but buyer context is scattered across calls, messages, CRM records, and individual sales representatives. A buyer may change their budget, preferred locality, or timeline over several conversations. When that context is lost, teams repeat questions, miss commitments, send irrelevant recommendations, and hand leads to colleagues without the background needed to help.

**LeadMind AI turns disconnected interactions into a continuous buyer relationship.**

A useful sales agent must remember not only what a buyer said, but what changed, what was promised, and what should happen next.

## What it does

- **Persistent buyer memory** — retains and recalls relevant conversational context across sessions using Hindsight.
- **Requirement evolution** — tracks changes to budget, location, configuration, and buying timeline while preserving history.
- **Grounded property matching** — matches buyer requirements against a known property catalogue instead of inventing listings.
- **Contextual follow-ups** — prepares next steps using buyer history, follow-up policies, and outstanding commitments.
- **Human handoffs** — gives sales representatives a concise briefing with requirements, changes, promises, and recalled context.
- **Sales visibility** — provides a CRM dashboard for leads, conversations, memory, follow-ups, properties, handoffs, and analytics.

> **Demo scenario:** Arjun Rao initially prefers a 3-BHK in Gachibowli. Later, he changes his preferred location to Kokapet. LeadMind recalls the earlier conversation, recognizes the change, preserves the requirement history, and uses the updated context for the next recommendation.

## Product tour

| Area | What to look for |
| --- | --- |
| Overview | Pipeline status and sales activity |
| Leads | Buyer profiles, qualification, and requirement history |
| Conversations | Context-aware conversations and qualification |
| AI Memory | Retained memories, recall, reflection, and memory comparison |
| Follow-ups | Planned follow-up actions and approval controls |
| Properties | Catalogue-backed property matching |
| Handoffs | Human-ready briefings and next actions |
| Analytics | CRM and sales performance visibility |
| Settings | Workspace and integration health/configuration |

## Architecture

~~~text
Next.js 15 / React 19 dashboard
            │
            │ REST API (/api/v1)
            │ HttpOnly session cookie + CSRF + RBAC
            ▼
       FastAPI backend
            │
            ├── PostgreSQL 16
            │     Authoritative CRM and transactional state
            ├── Agent orchestrator
            │     Validated tools and controlled actions
            ├── Hindsight Cloud
            │     Persistent conversational memory
            ├── Groq LLM
            │     Structured extraction and reasoning
            ├── Property matcher
            │     Catalogue-grounded recommendations
            └── Follow-up / handoff services
                         │
                         ▼
                  Background worker
~~~

### The important separation

| PostgreSQL is the source of truth for | Hindsight is used for |
| --- | --- |
| Lead identity and structured profile | Conversational and episodic context |
| Current budget and preferred location | Previous preferences and explanations |
| Immutable requirement history | Promises, objections, and discussion context |
| Appointments, follow-ups, and handoffs | Relevant context recalled for the next interaction |
| Tenant ownership and permissions | Memory scoped to the tenant and prospect |

A memory recall does not silently overwrite structured CRM data. Changes to structured requirements go through application validation and are recorded in requirement history.

### Technology

- **Frontend:** Next.js 15, React 19, TypeScript, Tailwind CSS, Recharts
- **Backend:** Python, FastAPI, Pydantic, SQLAlchemy 2.x
- **Database:** PostgreSQL 16, Alembic migrations
- **Memory:** Hindsight Cloud, hindsight-client
- **LLM:** Groq through a provider abstraction
- **Worker:** Python background worker
- **Quality:** Pytest, Ruff, ESLint, TypeScript, Playwright, Docker Compose

## Run locally

### Prerequisites

- Python 3.12+
- Node.js 20+ and npm
- Docker Engine / Docker Desktop with Docker Compose
- Hindsight and Groq credentials for the live AI + memory experience (optional for deterministic local development and tests)

### 1. Clone and configure

~~~bash
git clone https://github.com/vishnukusi/leadmind-ai.git
cd leadmind-ai
cp .env.example .env
~~~

Edit .env. At minimum, set a strong local SECRET_KEY. For live Hindsight and Groq functionality, configure HINDSIGHT_API_KEY and LLM_API_KEY. Keep all real credentials out of Git.

### 2. Start PostgreSQL

~~~bash
docker compose up -d db
~~~

### 3. Install and start the backend

~~~bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
alembic upgrade head
python -m app.db.seed
uvicorn app.main:app --host 127.0.0.1 --port 8000
~~~

If your environment uses a different dependency lock or setup script, follow the repository's current backend dependency files.

### 4. Start the frontend

In a second terminal from the repository root:

~~~bash
cd apps/web
npm ci
npm run dev
~~~

Open http://localhost:3000/login.

The seeded UrbanNest Realty workspace and users are fictional demonstration data. The demo admin email is admin@urbannest-demo.example.com; the password is controlled by DEMO_ADMIN_PASSWORD in your local .env. Never use demo credentials in production.

### Docker Compose

To run the complete local stack where configured:

~~~bash
docker compose up --build
~~~

The web app is served on port 3000 and the API on port 8000. Review .env.example and docker-compose.yml before exposing any service beyond your machine.

## Verify before a demo

Run the repository verification script:

~~~bash
./scripts/verify_all.sh
~~~

Check the API health endpoint:

~~~bash
curl -sS http://127.0.0.1:8000/api/v1/health | python3 -m json.tool
~~~

Run live integration tests only when valid Hindsight and Groq credentials are configured:

~~~bash
cd backend
.venv/bin/pytest -m live -v -s --tb=short
~~~

Live external-service tests can consume API quota and take longer than offline tests. CI should remain deterministic and must not depend on external API credentials.

For the judge-facing walkthrough and exact demo sequence, see docs/DEMO_SCRIPT.md.

## Security and trust boundaries

- The browser talks to the FastAPI API; it does not connect directly to PostgreSQL.
- Authentication uses HttpOnly cookies; mutating cookie-authenticated requests are protected by CSRF validation.
- Backend authorization and tenant scoping protect organization-owned records.
- Agent actions use validated application tools; the LLM is not granted arbitrary SQL or shell execution.
- Property recommendations must be grounded in the configured catalogue.
- External provider failures should be visible; do not claim a live memory recall or LLM response when a provider is unavailable.
- Keep secrets in environment variables or a secrets manager. Never commit .env, API keys, session cookies, or real customer data.

See docs/SECURITY.md for the security design and docs/KNOWN_ISSUES.md for limitations and external dependencies.

## Demo honesty: what is and is not live

The included UrbanNest Realty workspace, buyers, and property catalogue are fictional sample data.

The messaging inbox supports a clearly labeled simulated channel. The presence of a WhatsApp adapter or webhook code does **not** mean a live Meta WhatsApp Business account is connected. Live WhatsApp requires authorized Meta credentials and configuration.

Hindsight and Groq functionality depends on valid credentials and service availability. Before a presentation, verify the health page and run the live scenario; do not rely solely on a previous test report or a deployment badge.

## Documentation

| Document | Description |
| --- | --- |
| [Hackathon submission pack](docs/HACKATHON_SUBMISSION.md) | Project summary, judge narrative, demo sequence, submission checklist, and honest claims |
| [Demo script](docs/DEMO_SCRIPT.md) | 60-second pitch and full walkthrough |
| [Architecture](docs/ARCHITECTURE.md) | System boundaries, modules, and engineering rules |
| [Hindsight memory design](docs/HINDSIGHT_MEMORY_DESIGN.md) | Memory model, bank isolation, retain/recall/reflect |
| [Development guide](docs/DEVELOPMENT_GUIDE.md) | Local development and team workflow |
| [Deployment guide](docs/DEPLOYMENT.md) | Vercel, Render, Neon, and external service setup |
| [Security](docs/SECURITY.md) | Authentication, authorization, tenant isolation, and agent safety |
| [Testing](docs/TESTING.md) | Test strategy and previously recorded verification evidence |
| [Known issues](docs/KNOWN_ISSUES.md) | Open limitations and external dependencies |
| [Phase tracker](docs/PHASE_TRACKER.md) | Implementation progress and evidence |

## Project status

LeadMind is a hackathon prototype with a substantial local implementation. Its documentation distinguishes implemented application behavior, previously verified integrations, simulated channels, and external setup that remains necessary. Cloud deployment, provider credentials, and live messaging must be re-verified in the target environment before a public demonstration.

## Team

**Meelos** — HackWithHyderabad 4.0

---

Built to make every buyer conversation count.
