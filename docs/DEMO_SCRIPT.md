# Hackathon Demo Script — UrbanNest Realty (Fictional Data)

> **Honesty Note**: This demonstration uses 100% fictional **UrbanNest Realty** Hyderabad data and the standalone **simulated messaging channel** (no external WhatsApp Business account required). **Live Hindsight Cloud `v1.3.0`** (`https://api.hindsight.vectorize.io`) and **live Groq `qwen/qwen3.8-27b`** are verified against `.env`. Note that Groq's free tier enforces 1,000 output tokens/minute (OTPM), so space live conversation turns ~20–25 seconds apart (automatic `Retry-After` backoff handles shorter bursts).

## Verified Local Startup Commands
```bash
cd /Users/gunavishnu/.gemini/antigravity/scratch/leadmind-ai
# Ensure .env exists with HINDSIGHT_API_KEY and LLM_API_KEY (never commit .env!)
docker compose up -d db         # PostgreSQL 16 (leadmind-db)
cd backend && .venv/bin/alembic upgrade head && .venv/bin/python -m app.db.seed
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
```
In a second terminal:
```bash
export PATH="/Users/gunavishnu/.hermes/tools/node-26.12.1-darwin-arm64/bin:/Users/gunavishnu/.hermes/tools/npm-12.2.2-darwin-arm64/bin:$PATH"
cd /Users/gunavishnu/.gemini/antigravity/scratch/leadmind-ai/apps/web && npm run dev
```

Optional live integration self-test (creates and deletes its own temporary Hindsight banks):
```bash
cd /Users/gunavishnu/.gemini/antigravity/scratch/leadmind-ai/backend
.venv/bin/pytest -m live -v -s --tb=short
```

## 60-Second Core Demo (Verified Live with Hindsight Cloud + Groq)
1. **Sign In (`/login`)** — Click **Fill Demo** (`admin@urbannest-demo.example.com` / `UrbanNestDemo!2026`) and click **Sign In**. Point out the live green header pills: `DB · Connected`, `Hindsight · Connected`, and `LLM · Configured`.
2. **Overview (`/`)** — Highlight real PostgreSQL metrics (9 fictional leads across 5 executives), Lead Pipeline & Enquiry Sources charts, `Hindsight Memory (Vectorize): Connected`, `LLM Orchestrator: groq / qwen/qwen3.8-27b`, and the fictional demo banner.
3. **AI Memory — Live Hindsight + ON vs OFF (`/memory`)** — Select a prospect with retained history (or **Priya Nair**):
   - Show the green **`Hindsight status: Connected (https://api.hindsight.vectorize.io)`** banner, recalled Hindsight memory units, PostgreSQL `Changed Requirements` audit, and `Real Hindsight Operation Telemetry Log` (`retain` / `recall` latencies in ms).
   - Click **Run Comparison**: *With Memory* recalls structured context (`2 BHK`, `Kondapur`, `₹75.0 L`) and recommends matching UrbanNest units; *Without Memory* resets to generic discovery questions.
   - Click **Reflect** to trigger live Hindsight Cloud reflection over the prospect's buying journey.
4. **Live Conversation & Requirement Evolution (`/conversations`)** — Send a prospect turn (e.g., Arjun Rao switching from Gachibowli to Kokapet, or Priya revising budget `₹70L → ₹75L` and postponing her visit to Saturday):
   - Live Groq `qwen/qwen3.8-27b` replies grounded strictly in the verified UrbanNest demo catalogue (`groq` badge shown under the message, `memory_used=true` when recalled from Hindsight Cloud).
   - Requirement changes are preserved in `lead_requirement_history`, and site-visit requests trigger appointment creation + human handoff.
5. **Salesperson Briefing (`/handoffs`)** — Open the briefing showing current requirements, budget/location evolution, pending promises, site-visit status, recommended next action, and executive assignment controls.

## Deep Technical Additions
- **Lead Detail (`/leads/[id]`)** — Immutable `Requirement Evolution History` (`₹70.0 L → ₹75.0 L` for Priya).
- **Follow-ups (`/follow-ups`)** — Human approval gate (`Pending Approval` → `Approve & Schedule` → `Run Due Tasks`), opt-out auto-cancellation & reschedule block, frequency limits.
- **Properties (`/properties`)** — Deterministic Lead Matcher showing exact vs approximate badges and INR budget deltas.
- **Analytics (`/analytics`) & Settings (`/settings`)** — Real SQL funnel, executive workload vs open handoffs, contact-frequency policy editor, and live integration health (`Hindsight: Connected`, `groq · qwen/qwen3.8-27b`, `WhatsApp: Simulated Only`).
