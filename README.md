<!--
  LeadMind AI — product README
  Keep product claims aligned with docs/KNOWN_ISSUES.md and the live demo configuration.
-->

<div align="center">

# LeadMind AI

### Every buyer remembered. Every conversation connected. Every next step clearer.

**A persistent-memory AI sales workspace built for residential real-estate teams.**

<br/>

[![Next.js](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev/)
[![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/API-FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![PostgreSQL](https://img.shields.io/badge/Data-PostgreSQL-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Memory](https://img.shields.io/badge/Long--term%20memory-Hindsight-7357C8)](https://vectorize.io/)
[![Engineering](https://img.shields.io/badge/Engineering-Agent--assisted%20reviews-6B7CFF)](#agentic-ai-in-the-way-we-built-leadmind)
[![Team](https://img.shields.io/badge/Built%20by-Meelos-FF8A4C)](#team)

<br/>

[**Explore the product**](https://leadmind-ai-staging.vercel.app) · [**Read the submission pack**](docs/HACKATHON_SUBMISSION.md) · [**Run it locally**](#-run-leadmind-locally)

</div>

---

## The relationship is the product. Don't lose the context.

A buyer rarely makes a decision in one conversation. They share a budget, explain what matters, raise objections, change locations, ask for options, and come back days later.

But most sales workflows remember the *latest message* — not the relationship behind it.

**LeadMind AI is designed to change that.**

It gives real-estate teams an AI sales workspace that connects buyer conversations over time. It recalls useful context, follows changing requirements, finds catalogue-backed property options, prepares thoughtful follow-ups, and helps a human advisor pick up exactly where the conversation left off.

> **Not another chatbot. A sales agent that remembers why the conversation matters.**

## Meet LeadMind

| <div align="center">🧠</div> | <div align="center">🏡</div> | <div align="center">🤝</div> |
|:---:|:---:|:---:|
| **Persistent memory** | **Grounded property matching** | **Human-ready handoffs** |
| Bring relevant buyer context forward across sessions. | Match current requirements against the configured property catalogue. | Give advisors the buyer's story, changes, and next steps. |

## One buyer. A changing story. No lost context.

Here's a simplified journey from the fictional **UrbanNest Realty** demo workspace.

<div align="center">

| 01 · FIRST CONVERSATION | 02 · REQUIREMENTS CHANGE | 03 · LEADMIND CONNECTS THE DOTS |
|:---:|:---:|:---:|
| **Arjun Rao** wants a 3-BHK in Gachibowli with a budget of ₹85 lakh. | A few days later, he says he now prefers Kokapet. | LeadMind recalls the earlier discussion, recognises the change, and carries the latest requirement into the next step. |

</div>

From there, the team can explore suitable properties, prepare a relevant follow-up, or hand the conversation to an advisor with the context already assembled.

*Arjun Rao, UrbanNest Realty, and all buyer, property, and conversation records shown in the example are fictional demo data.*

## Built around the real sales workflow

### 🧠 Memory that carries the conversation forward
- Retains and recalls relevant conversational context across sessions using Hindsight.
- Helps surface buyer preferences, objections, commitments, and earlier discussions.
- Keeps contextual memory distinct from authoritative CRM records.

### 🏘️ Property matching with a source of truth
- Matches buyer requirements against the configured property catalogue.
- Uses current structured requirements rather than relying on an old chat message.
- Makes budget mismatches visible instead of inventing availability.

### 🔁 Follow-ups with context
- Prepares next-step actions using buyer history and current requirements.
- Supports approval and contact-policy safeguards.
- Keeps the human team in control of customer-facing actions.

### 🤝 Handoffs that don't start from zero
- Builds a concise briefing for the next sales representative.
- Brings together current needs, requirement changes, relevant context, and pending commitments.
- Makes it easier for a human advisor to continue naturally.

### 📊 One workspace for the team
The application brings the core sales workflow into one place:

**Overview · Leads · Conversations · AI Memory · Follow-ups · Properties · Handoffs · Analytics · Settings**

## What makes LeadMind different?

| Typical CRM / chatbot workflow | LeadMind's approach |
|---|---|
| Stores fields or the latest conversation | Connects structured CRM data with persistent conversational context |
| A changed preference can overwrite the old one | Preserves requirement changes and their history |
| Generic follow-up reminders | Context-aware follow-up preparation |
| Human handoff means reading the whole thread | A focused briefing helps the next advisor take over |
| AI suggestions can be hard to verify | Property matching is grounded in the configured catalogue |

## Under the hood

LeadMind combines a structured CRM with a separate contextual memory layer. Each has a clear responsibility.

<div align="center">

```mermaid
flowchart TB
    UI["Next.js · React sales workspace"]
    API["FastAPI · Authenticated REST API"]
    ORCH["Agent orchestration + validated domain tools"]
    PG[("PostgreSQL\nStructured CRM source of truth")]
    H["Hindsight\nPersistent conversational memory"]
    L["Groq LLM\nLanguage understanding + generation"]
    WORK["Background worker\nFollow-ups + handoffs"]

    UI --> API
    API --> ORCH
    API <--> PG
    ORCH <--> PG
    ORCH <--> H
    ORCH <--> L
    ORCH --> WORK
    WORK --> PG
```

</div>

### Two kinds of memory. Two clear jobs.

| PostgreSQL — the record | Hindsight — the context |
|---|---|
| Current structured lead requirements | Conversational preferences and details |
| Requirement change history | Earlier discussions and relevant observations |
| Tasks, appointments, and workflow state | Objections, promises, and buyer context |
| Tenant ownership and audit history | Recall of context across sessions |

**A memory recall does not silently overwrite CRM facts.** Structured changes go through application validation and are recorded in the CRM history.

### Why we chose Hindsight — memory that compounds over time

Hindsight is not a decorative chatbot feature in LeadMind. It provides the long-term conversational memory layer that makes a buyer relationship usable across many separate interactions.

A typical CRM can store a buyer's latest budget and preferred location. Hindsight helps LeadMind recover the *story behind those fields*: why the buyer changed locations, which trade-offs they discussed, what objections came up, what the advisor promised, and what should be remembered before the next conversation.

**The Hindsight capabilities that matter most in this project**

| Capability | How LeadMind uses it | Practical value |
|---|---|---|
| **Retain** | Stores distilled, durable buyer facts and conversation context in a prospect-specific memory bank. | Advisors don't have to reconstruct a buyer's history from long message threads. |
| **Recall** | Retrieves context relevant to the current buyer question or incoming message. | The agent can respond with continuity instead of treating every message as a first conversation. |
| **Reflect** | Synthesizes retained facts into a concise, advisor-ready view. | Helps surface evolving preferences, objections, promises, and next steps without manually rereading everything. |
| **Observations** | Lets Hindsight derive useful observations from retained experiences. | Repeated signals and changing preferences can become easier to recognize over time. |

**An example:** a buyer first asks for a 3-BHK in Gachibowli, later moves their preference to Kokapet, and then asks whether a previously discussed budget still works. PostgreSQL remains authoritative for the current approved requirement and its change history. Hindsight can recall the earlier conversation and explain the context behind the change. The agent can then use both sources to prepare a grounded next step.

#### How this improves project efficiency

- **Less repeated discovery:** relevant preferences and prior discussions can be recalled instead of asking the buyer to repeat them.
- **Faster handoffs:** an advisor can start from a synthesized buyer story, including unresolved questions and commitments.
- **Better continuity:** context survives across sessions rather than depending on one chat window or the latest message.
- **More focused agent prompts:** the orchestrator can retrieve relevant memories instead of sending an entire conversation history every time.
- **Correctable memory:** human corrections are recorded and can supersede outdated retained facts.

#### Isolation and trust boundaries

LeadMind creates a Hindsight bank per organization-and-prospect pair, using the format `org_{organization_id_hex}__lead_{lead_id_hex}`. Calls are made only after the backend verifies tenant ownership, and include organization and lead tags. PostgreSQL remains the system of record for structured requirements, consent, ownership, tasks, and audit history. Hindsight recall never silently overwrites those records.

Hindsight is an external dependency: the application reports its real health and operation status. If it is unavailable, LeadMind must surface the failure and continue only through the explicitly supported non-memory path; it must not pretend a memory was recalled or retained.

Implementation details and the verified SDK contract: [Hindsight memory design](docs/HINDSIGHT_MEMORY_DESIGN.md).

### Technology stack

| Layer | Tools |
|---|---|
| Web application | Next.js 15, React 19, TypeScript, Tailwind CSS |
| Backend API | Python, FastAPI, Pydantic |
| Database | PostgreSQL 16, SQLAlchemy, Alembic |
| Persistent memory | Hindsight Cloud, Python client |
| LLM | Groq through a provider abstraction |
| Background processing | Python worker |
| Quality and testing | Pytest, Playwright, Ruff, ESLint, TypeScript, Docker Compose |

## Designed with boundaries, not just prompts

AI is useful in a sales workflow only when the surrounding system is trustworthy.

- **Tenant isolation:** organization ownership is checked for lead operations.
- **Controlled tools:** agent inputs are validated; the LLM is not granted arbitrary SQL or shell access.
- **Structured truth:** PostgreSQL remains authoritative for CRM state.
- **Grounded matching:** property results come from the configured catalogue.
- **Safer follow-ups:** approval, frequency, and opt-out safeguards are part of the workflow.
- **Session security:** HttpOnly cookie sessions and CSRF protection.
- **Honest failure states:** unavailable external services should be visible, not disguised as successful AI behavior.

More detail: [Security](docs/SECURITY.md) · [Architecture](docs/ARCHITECTURE.md) · [Known issues](docs/KNOWN_ISSUES.md)

## Agentic AI in the way we built LeadMind

We used an agent-assisted engineering workflow to help build and validate LeadMind—not just to generate code, but to challenge decisions and check the quality of the system from different perspectives.

The workflow used specialized AI-agent roles with focused responsibilities:

| Agent role | What it examined | Why it mattered |
|---|---|---|
| **Architecture reviewer** | Service boundaries, data ownership, API contracts, and the separation between PostgreSQL and Hindsight. | Helped keep the system modular and prevented memory, CRM, and UI responsibilities from becoming tangled. |
| **Code reviewer** | Backend and frontend changes, error paths, security-sensitive logic, and consistency with existing patterns. | Added another review pass before changes were accepted. |
| **Test auditor** | Unit and integration test coverage, regression cases, and failure scenarios. | Helped identify untested behavior and turn discovered issues into repeatable checks. |
| **Tenant-workflow auditor** | Registration, authentication, organization-scoped queries, lead access, and prospect memory-bank boundaries. | Checked that one real-estate team cannot access another tenant's leads or contextual memories. |
| **Integration verifier** | API/UI behavior, migrations, CI results, and external-service health assumptions. | Helped distinguish a passing code check from a genuinely working deployed integration. |

### Why this mattered for multi-tenant SaaS

LeadMind is designed for multiple independent real-estate organizations. Each tenant has its own users, leads, conversations, properties, tasks, and prospect memories. The agent-assisted review process repeatedly examined cross-tenant scenarios—for example, whether a user from Organization A could list, read, update, or recall memories for a lead belonging to Organization B.

These agents acted as focused engineering reviewers and test assistants. Their suggestions were checked against the codebase and automated tests; they were not given unrestricted database or production access, and their involvement does not mean the deployed product runs a swarm of autonomous coding agents.

**The outcome we aimed for:** faster review cycles, earlier discovery of architectural and isolation mistakes, clearer regression coverage, and more confidence when changing a system where tenant boundaries matter.

See [Agent design](docs/AGENT_DESIGN.md), [Architecture](docs/ARCHITECTURE.md), and [Testing](docs/TESTING.md) for the implemented runtime and verification details.

## 🚀 Run LeadMind locally

Want to explore the project or run the demo on your machine? Start here.

### Requirements

- Python 3.12+
- Node.js 20+ and npm
- Docker with Docker Compose
- Optional: Hindsight Cloud credentials and a Groq API key for live external AI functionality

### 1. Get the code

```bash
git clone https://github.com/vishnukusi/leadmind-ai.git
cd leadmind-ai
cp .env.example .env
```

Set a strong local `SECRET_KEY` in `.env`. Configure `HINDSIGHT_API_KEY` and `LLM_API_KEY` if you want to use the live external memory and LLM services. Never commit your `.env` file or expose real credentials.

### 2. Start the database

```bash
docker compose up -d db
```

### 3. Install and run the API

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head
python -m app.db.seed
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 4. Start the web app

Open another terminal from the repository root:

```bash
cd apps/web
npm ci
npm run dev
```

Open **[http://localhost:3000/login](http://localhost:3000/login)**.

The seeded UrbanNest workspace and accounts are fictional demo data. Use the demo credentials configured by your local environment and seed settings. Never reuse demo credentials in production.

### 5. Verify your setup

From the repository root:

```bash
./scripts/verify_all.sh
```

You can also run the frontend checks independently:

```bash
cd apps/web
npm ci
npm run lint
npm run typecheck
npm run build
npm run test:e2e
```

Backend offline and live-provider test guidance is in [Testing](docs/TESTING.md). Live tests require valid external credentials and should not be confused with deterministic CI tests.

## See it in action

For the intended product walkthrough, use the [Demo Script](docs/DEMO_SCRIPT.md). Before presenting, work through the [Demo Readiness Checklist](docs/DEMO_CHECKLIST.md).

**A note on integrations:** the messaging inbox is simulated unless a real WhatsApp Business Cloud account has been configured and verified. A deployed URL or passing CI does not by itself prove live Hindsight or Groq connectivity. The current staging service must have a valid Hindsight Cloud endpoint and API key configured, with `HINDSIGHT_ENABLED=true`, before its memory integration is live. Check service health and run the live integration scenario before describing those integrations as live.

## Explore the docs

| Want to understand… | Start here |
|---|---|
| Product story and judge narrative | [Hackathon submission pack](docs/HACKATHON_SUBMISSION.md) |
| System components and boundaries | [Architecture](docs/ARCHITECTURE.md) |
| Agent orchestration and tools | [Agent design](docs/AGENT_DESIGN.md) |
| API endpoints and contracts | [API reference](docs/API_REFERENCE.md) |
| Tables and persistence model | [Database design](docs/DATABASE_DESIGN.md) |
| Persistent memory behavior | [Hindsight memory design](docs/HINDSIGHT_MEMORY_DESIGN.md) |
| Security model | [Security](docs/SECURITY.md) |
| Test strategy and recorded evidence | [Testing](docs/TESTING.md) |
| Current limitations and open work | [Known issues](docs/KNOWN_ISSUES.md) |
| Local development | [Development guide](docs/DEVELOPMENT_GUIDE.md) |
| Delivery progress | [Phase tracker](docs/PHASE_TRACKER.md) |
| Deployment and environments | [Deployment guide](docs/DEPLOYMENT.md) |
| Demo narrative | [Demo script](docs/DEMO_SCRIPT.md) |
| Final demo checks | [Demo checklist](docs/DEMO_CHECKLIST.md) |
| Submission preparation | [Submission guide](docs/SUBMISSION_GUIDE.md) |

## Project status

LeadMind AI is a hackathon prototype with a substantial application implementation. Some capabilities depend on external credentials and environment configuration. The repository documentation distinguishes implemented application workflows, previously recorded verification, simulated channels, and integrations that must be verified in the target environment.

## Team

<div align="center">

### Built with purpose by **Meelos**

**HackWithHyderabad 4.0**

*We believe the best sales experience starts when a customer doesn't have to repeat themselves.*

[Repository](https://github.com/vishnukusi/leadmind-ai) · [Staging preview](https://leadmind-ai-staging.vercel.app)

</div>

---

<div align="center">

**LeadMind AI — Make every buyer conversation count.**

</div>
