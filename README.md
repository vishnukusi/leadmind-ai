# LeadMind AI

<p align="center">
  <strong>Remember every buyer. Understand every change. Make every follow-up count.</strong>
</p>

<p align="center">
  A persistent-memory AI sales agent for residential real-estate teams.
</p>

---

LeadMind AI helps real-estate teams maintain continuity across long-running buyer conversations. It remembers relevant context, tracks evolving requirements, prepares grounded property recommendations and follow-ups, and gives human sales representatives a useful handoff brief.

The project is demonstrated with **UrbanNest Realty**, a fictional Hyderabad real-estate business and clearly labeled demo dataset. The hackathon team is **Meelos**.

> **Core idea:** We are not building a system that sends more follow-up messages. We are building a system that knows why, when, and how to follow up with each individual prospect.

## Why this matters

Real-estate enquiries often span multiple calls and messages. A buyer may share a budget, preferred locality, bedroom count, timeline, and concerns—and later change some of them. When that context is lost:

- Buyers have to repeat information they already shared.
- Sales representatives can miss commitments and follow-ups.
- Old requirements can be mistaken for current preferences.
- Human handoffs lack the context needed to continue the conversation.

LeadMind AI is designed to preserve that context and turn it into a useful next action.

## What LeadMind does

- **Persistent buyer memory:** retains and recalls relevant conversational context across sessions using Hindsight.
- **Requirement evolution:** records structured changes—such as Gachibowli to Kokapet—without erasing the history of what changed.
- **Grounded property matching:** matches buyers against the configured property catalogue and surfaces budget differences rather than inventing availability.
- **Contextual follow-ups:** prepares follow-up actions using buyer context, with approval and contact-policy controls.
- **Human handoffs:** prepares a briefing with current requirements, changes, pending promises, and recalled context.
- **Sales workspace:** provides a dashboard for leads, conversations, memory, follow-ups, properties, handoffs, analytics, and settings.

## Product walkthrough

A typical buyer journey in the UrbanNest demo:

1. Arjun Rao enquires about a 3-BHK home in Gachibowli with a budget of ₹85 lakh.
2. In a later conversation, he changes his preferred location to Kokapet.
3. LeadMind recalls the earlier context and the updated preference instead of starting discovery from scratch.
4. The property matcher uses the current requirements and explains any budget mismatch.
5. A follow-up can be prepared for approval, or the conversation can be handed to a human advisor with a contextual briefing.

All people, properties, conversations, and business records in this walkthrough are fictional demonstration data.

## Architecture

LeadMind AI uses a modular-monolith backend, a separate web frontend, a background worker, a transactional database, and a dedicated persistent-memory service.

```text
Next.js 15 / React 19 dashboard
            |
            | REST API (cookie session + CSRF)
            v
       FastAPI backend
            |
    +-------+-------------------+
    |                           |
    v                           v
PostgreSQL 16              Agent orchestration
(system of record)              |
    |                 +---------+-----------+
    |                 |         |           |
    |                 v         v           v
    |              Hindsight   Groq     Domain tools
    |              memory      LLM      & policies
    |                 |         |           |
    +-----------------+---------+-----------+
                      |
                      v
             Follow-up / handoff
                background worker
```

### Technology

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Web | Next.js 15, React 19, TypeScript, Tailwind CSS | Sales workspace and user interaction |
| API | FastAPI, Python | Authentication, REST endpoints, orchestration |
| Data | PostgreSQL 16, SQLAlchemy 2.x, Alembic | Authoritative structured CRM state and audit history |
| Validation | Pydantic v2 | Typed API contracts and validated agent tool inputs |
| Persistent memory | Hindsight Cloud, official Python client | Retain, recall, and reflect over conversational context |
| LLM | Groq, OpenAI-compatible provider interface | Language understanding and response generation |
| Worker | Python background worker | Scheduled follow-ups and outbound processing |
| Tests | Pytest, Playwright, Ruff, ESLint, TypeScript | Backend, frontend, and end-to-end verification |

## An important architectural distinction

**PostgreSQL is the source of truth for structured business state. Hindsight is the source of persistent conversational context.**

PostgreSQL stores structured lead requirements, requirement history, consent and opt-out state, tasks, appointments, properties, handoffs, and audit events. Hindsight retains and retrieves conversational facts, preferences, objections, promises, and other contextual information.

A memory recall does not silently overwrite structured CRM fields. Changes pass through validation and are recorded in requirement history.

## Safety and reliability principles

- Tenant-scoped data access; organization ownership is checked before lead operations.
- Prospect-specific Hindsight memory banks and organization/lead tags.
- Validated Pydantic tools; the LLM is not given arbitrary SQL or code execution.
- Structured property matching is grounded in the configured catalogue.
- Follow-ups include approval, frequency, and opt-out safeguards.
- External provider failures are surfaced honestly; the system must not pretend a memory was recalled when Hindsight is unavailable.
- Frontend authentication uses HttpOnly cookies and CSRF protection; browser code does not store bearer tokens in local storage.
- Demo data is fictional. Do not put real customer information or production credentials in this repository.

See [Security](docs/SECURITY.md), [Architecture](docs/ARCHITECTURE.md), and [Known Issues](docs/KNOWN_ISSUES.md).

## Quick start

### Prerequisites

- Python 3.12+
- Node.js 20+ and npm
- Docker with Docker Compose
- Optional: Hindsight Cloud API credentials and a Groq API key for live AI functionality

### 1. Clone and configure

```bash
git clone https://github.com/vishnukusi/leadmind-ai.git
cd leadmind-ai
cp .env.example .env
```

Edit `.env` and set a strong local `SECRET_KEY`. For live memory and LLM features, configure `HINDSIGHT_API_KEY` and `LLM_API_KEY`. Never commit `.env` or share credentials.

### 2. Start PostgreSQL

```bash
docker compose up -d db
```

### 3. Install backend dependencies and migrate

The backend dependency manifest is maintained in `backend/requirements*.txt` / the backend project configuration in this repository. Create an isolated virtual environment and install the repository's backend dependencies before running migrations.

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head
python -m app.db.seed
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 4. Start the frontend

In a second terminal:

```bash
cd apps/web
npm ci
npm run dev
```

Open [http://localhost:3000/login](http://localhost:3000/login).

The seeded UrbanNest demo workspace and accounts are fictional. Use the demo credentials configured by your local `.env` / seed settings; do not reuse demo credentials in production.

## Verification

From the repository root, the documented verification entry point is:

```bash
./scripts/verify_all.sh
```

Frontend checks can also be run independently:

```bash
cd apps/web
npm ci
npm run lint
npm run typecheck
npm run build
npm run test:e2e
```

Backend offline and live-provider tests are described in [Testing](docs/TESTING.md). Live tests require configured external credentials and should not be treated as ordinary offline CI tests.

## Demo and deployment

- [Demo script](docs/DEMO_SCRIPT.md) — concise pitch and longer walkthrough.
- [Deployment guide](docs/DEPLOYMENT.md) — staging/production configuration and operational notes.
- [Demo readiness checklist](docs/DEMO_CHECKLIST.md) — last-mile checks before presenting.
- [Submission guide](docs/SUBMISSION_GUIDE.md) — hackathon deliverables and evidence checklist.

**Integration honesty:** the messaging inbox is simulated unless a real WhatsApp Business Cloud account has been configured and verified. A working staging URL or passing CI does not, by itself, prove live Hindsight/Groq connectivity. Check the application's health/settings views and run the live integration tests before claiming live-provider status.

## Documentation

| Document | What it covers |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | Components, boundaries, repository layout |
| [Agent design](docs/AGENT_DESIGN.md) | Agent orchestration and tool boundaries |
| [API reference](docs/API_REFERENCE.md) | Backend API surface and contracts |
| [Database design](docs/DATABASE_DESIGN.md) | Data model and persistence design |
| [Hindsight memory design](docs/HINDSIGHT_MEMORY_DESIGN.md) | Memory model, bank isolation, retain/recall/reflect |
| [Security](docs/SECURITY.md) | Authentication, tenant isolation, agent safety, operational risks |
| [Testing](docs/TESTING.md) | Test strategy and recorded verification evidence |
| [Known issues](docs/KNOWN_ISSUES.md) | External dependencies, limitations, and open work |
| [Development guide](docs/DEVELOPMENT_GUIDE.md) | Local development and team workflow |
| [Phase tracker](docs/PHASE_TRACKER.md) | Delivery status and milestones |
| [Deployment](docs/DEPLOYMENT.md) | Environment setup and deployment guidance |
| [Demo script](docs/DEMO_SCRIPT.md) | Judge-facing product walkthrough |
| [Demo checklist](docs/DEMO_CHECKLIST.md) | Final pre-demo validation |
| [Submission guide](docs/SUBMISSION_GUIDE.md) | Hackathon submission preparation |

## Team

**Meelos** — HackWithHyderabad 4.0

Project repository: [github.com/vishnukusi/leadmind-ai](https://github.com/vishnukusi/leadmind-ai)

---

*Built to make every buyer conversation count.*
