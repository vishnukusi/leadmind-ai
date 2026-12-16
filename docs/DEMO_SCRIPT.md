# Hackathon Demo Script — UrbanNest Realty (Fictional Data)

> **Honesty Note**: This demonstration uses 100% fictional **UrbanNest Realty** Hyderabad data and the standalone **simulated messaging channel** (no external WhatsApp Business account required). Connect `HINDSIGHT_API_URL` + `HINDSIGHT_API_KEY` and `LLM_API_KEY` (Groq) in `.env` before judging so live Hindsight recall and Groq inference are active instead of `Hindsight · Unreachable` / `deterministic_fallback`.

## Verified Local Startup Commands
```bash
cd /Users/gunavishnu/.gemini/antigravity/scratch/leadmind-ai
cp .env.example .env            # Optional: add real HINDSIGHT_API_KEY and LLM_API_KEY
docker compose up -d db         # PostgreSQL 16 (leadmind-db)
cd backend && .venv/bin/alembic upgrade head && .venv/bin/python -m app.db.seed
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
```
In a second terminal:
```bash
export PATH="/Users/gunavishnu/.hermes/tools/node-26.12.1-darwin-arm64/bin:/Users/gunavishnu/.hermes/tools/npm-12.2.2-darwin-arm64/bin:$PATH"
cd /Users/gunavishnu/.gemini/antigravity/scratch/leadmind-ai/apps/web && npm run dev
```

## 60-Second Core Demo (All Steps Verified Locally)
1. **Sign In (`/login`)** — Click **Fill Demo** (`admin@urbannest-demo.example.com` / `UrbanNestDemo!2026`) and click **Sign In**. Point out the live `DB · Connected`, `Hindsight`, and `LLM` header pills.
2. **Overview (`/`)** — Highlight real PostgreSQL metrics (9 fictional leads across 5 executives), Lead Pipeline & Enquiry Sources charts, follow-ups awaiting human approval, and the fictional demo banner.
3. **AI Memory — ON vs OFF (`/memory`)** — Select **Priya Nair** (2 BHK, Kondapur, revised ₹70L → ₹75L, WhatsApp preference, visit postponed to Saturday). Click **Run Comparison**:
   - *With Memory*: recalls structured context (`2 BHK`, `Kondapur`, `₹75.0 L`) and surfaces grounded Kondapur matches. *(Once Hindsight is connected, live vector/graph/temporal memories populate here too.)*
   - *Without Memory*: resets to generic discovery questions.
   - Point out the real `Hindsight Operation Telemetry Log` at the bottom proving zero fabricated recalls.
4. **Live Conversation & Requirement Evolution (`/conversations`)** — Open **Arjun Rao** (3 BHK, Gachibowli, ₹85L, 30-day timeline) and send:
   > *"Actually switch location to Kokapet. Can you show available properties and schedule a site visit on Sunday?"*
   Verified result: reply acknowledges `"shifted your preferred area from Gachibowli to Kokapet"`, recommends *UrbanNest Lakeview Residences Kokapet*, preserves `Gachibowli` in `lead_requirement_history`, creates a site-visit appointment + approval-gated follow-up task, and flips the thread to **Handed Off**.
5. **Salesperson Briefing (`/handoffs`)** — Open the new briefing showing requirements, changes, pending promises, site-visit status, recommended next action, and executive assignment controls.

## Deep Technical Additions
- **Lead Detail (`/leads/[id]`)** — Immutable `Requirement Evolution History` (`₹70.0 L → ₹75.0 L` for Priya).
- **Follow-ups (`/follow-ups`)** — Human approval gate (`Pending Approval` → `Approve & Schedule` → `Run Due Tasks`), opt-out auto-cancellation & reschedule block, frequency limits.
- **Properties (`/properties`)** — Deterministic Lead Matcher showing exact vs approximate badges and INR budget deltas.
- **Analytics (`/analytics`) & Settings (`/settings`)** — Real SQL funnel, executive workload vs open handoffs, contact-frequency policy editor, and integration status.
