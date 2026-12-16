# Hackathon Demo Script — UrbanNest Realty (Fictional Data)

> **Honesty Note**: This showcase uses **100% fictional UrbanNest Realty (Hyderabad)** CRM and property data alongside a **labeled simulated messaging inbox** (no external WhatsApp Business account required). Live **Hindsight Cloud `v1.3.0`** (`https://api.hindsight.vectorize.io`) and live **Groq `qwen/qwen3.8-27b`** run with **`ALLOW_DETERMINISTIC_FALLBACK=false`** in the local demo `.env`, so Groq rate limits never silently fall back to rules.

## Pre-Demo Readiness Checklist (Run 2 Minutes Before Presenting)
```bash
cd /Users/gunavishnu/.gemini/antigravity/scratch/leadmind-ai
docker compose up -d db                                         # PostgreSQL 16 (preserves existing data)
cd backend && .venv/bin/alembic upgrade head && .venv/bin/python -m app.db.seed  # Idempotent: skips if already seeded
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
```
In a second terminal:
```bash
cd /Users/gunavishnu/.gemini/antigravity/scratch/leadmind-ai/apps/web
npm run dev
# Or production standalone:
# npm run build && cp -r .next/static .next/standalone/.next/static && HOSTNAME=127.0.0.1 PORT=3000 node .next/standalone/server.js
```
Confirm all three services are green before starting:
```bash
curl -sS http://127.0.0.1:8000/api/v1/health | python3 -m json.tool
# Expect: database="connected", hindsight="connected" (version="1.3.0"), llm="configured" (groq / qwen/qwen3.8-27b)
```
*Check `/settings` visually: confirm `Hindsight Memory: Connected · v1.3.0` and `Deterministic fallback: Disabled (strict live LLM mode)`.*

---

## 60-Second Core Demo (Tight Judge Pitch)
1. **Login (`/login`) — 5s**: Click **Fill Demo** → **Sign In**. Point to the green top-right health pills (`DB · Connected`, `Hindsight · Connected`, `LLM · Configured`).
2. **Overview (`/`) — 10s**: Highlight the 4-step thesis strip (`1 · Problem & Enquiry` → `2 · Hindsight Memory` → `3 · Grounded Follow-up` → `4 · Human Handoff`), the real PostgreSQL pipeline (`9` leads), and the fictional dataset notice.
3. **Live Requirement Change (`/conversations` → Arjun Rao) — 15s**: Send:
   > *"Actually I changed my preferred location from Gachibowli to Kokapet. Can you suggest 3 BHK options under ₹85 lakh?"*
   Show the live `groq` response naming *UrbanNest Lakeview Residences Kokapet* with clean bold formatting (no raw `**`), right sidebar updating to `Kokapet`, and `Qualification` score updating.
4. **Live Hindsight Memory (`/memory?leadId=<Arjun>`) — 15s**: Show `Hindsight status: Connected v1.3.0`, the retained Hindsight unit (*"preferred property location changed from Gachibowli to Kokapet"*), the PostgreSQL `Changed Requirements` audit, and click **Run Comparison** to show **WITH MEMORY (Hindsight recalls pulled live)** vs **WITHOUT MEMORY (repeats discovery questions)**.
5. **Human Handoff Briefing (`/handoffs`) — 15s**: *(Optional quick click to Priya Nair or escalated Arjun)* Show `Recommended Next Action`, `Requirement Changes (Evolution Preserved)`, `Pending Promises`, and `Recalled Hindsight Memory` — zero repeated questions for the prospect.

---

## 3-Minute Full Demonstration Script (All 14 Verified Steps)
1. **0:00–0:15 — Sign In & System Health (`/login` → `/`)**: Click **Fill Demo** and sign in. Explain the problem ("Salespeople forget prior calls, prospects repeat budgets, hot leads hand off blind"). Point to the clickable header pills linking to `/settings`.
2. **0:15–0:30 — Overview Dashboard (`/`)**: Walk through the 4-step strip, real PostgreSQL KPIs (`9` fictional leads, `5` executives), Lead Pipeline bar chart, Enquiry Sources donut, and `Follow-ups Awaiting Approval`.
3. **0:30–0:45 — Arjun's Lead Profile (`/leads` → Arjun Rao)**: Open Arjun (`3 BHK`, `Gachibowli`, `₹85.0 L`, `Within 30 days`). Note the deterministic `memory_bank_id` (`org_...__lead_...`) and immutable `Requirement Evolution History`.
4. **0:45–1:10 — Conversation & Location Change (`/conversations`)**: Open Arjun's simulated thread (note the honest `"Simulated demo channel"` label). Send:
   > *"Actually I changed my preferred location from Gachibowli to Kokapet. Can you suggest 3 BHK options under ₹85 lakh?"*
   Confirm `groq` badge, `Location: Kokapet` in the profile sidebar, zero literal `**`, and grounded *UrbanNest Lakeview Residences Kokapet* recommendation (`₹79.0 L–₹88.0 L`, `Ready to move`).
5. **1:10–1:40 — AI Memory & Hindsight Cloud (`/memory`)**: Navigate to **AI Memory** for Arjun.
   - Show green `Hindsight status: Connected v1.3.0 (https://api.hindsight.vectorize.io)`.
   - Point out the live `Real Hindsight Operation Telemetry Log` showing real `retain` (`~5s`) and `recall` latency rows in ms.
   - Show the extracted Hindsight memory unit (`Gachibowli → Kokapet`) and click **Reflect** to display the clean `Hindsight Reflection Synthesis`.
   - Click **Run Comparison** (`Dry-run comparison · no DB mutation · real Hindsight recall`) to contrast **WITH MEMORY** (1+ Hindsight unit pulled live + Kokapet recommendations) vs **WITHOUT MEMORY** (stateless generic discovery questions).
6. **1:40–1:55 — Deterministic Property Matching (`/properties`)**: Select Arjun and click **Match Properties**. Show *UrbanNest Lakeview Residences Kokapet* ranked **`Exact · 100`** with honest delta note (*"Upper configurations reach ₹88.0 L (₹3.0 L above budget)."*).
7. **1:55–2:10 — Context-Driven Follow-up (`/follow-ups`)**: Click **Schedule Follow-up** for Arjun (e.g., *"Share Kokapet brochure with Arjun"*). Highlight human approval gating (`Pending Approval` → `Approve & Schedule`), frequency caps, and opt-out protection.
8. **2:10–2:30 — Site Visit & Human Escalation (`/conversations`)**: *(At least ~25s have now elapsed since Turn 1, keeping comfortably inside Groq's free-tier 1,000 OTPM window.)* Send:
   > *"Great, please schedule a site visit this Sunday at Lakeview Residences Kokapet. I want to proceed with a human advisor."*
   Confirm **`Hindsight recall`** + **`groq`** badges, **`Handed Off`** status, and click **`View Briefing →`**.
9. **2:30–2:45 — Salesperson Briefing (`/handoffs`)**: Show Arjun's complete briefing: `Recommended Next Action`, `Current Requirements` (`Kokapet`), `Pending Promises`, `Site Visit Status`, **`Requirement Changes (Evolution Preserved)`**, and **`Recalled Hindsight Memory`**.
10. **2:45–3:00 — Analytics & Strict Mode Verification (`/analytics` → `/settings`)**: Show real SQL `Conversion Funnel by Stage`, `Executive Workload vs Open Handoffs`, `Hindsight OK` counter, and finish on `/settings` proving `Hindsight Memory: Connected · v1.3.0`, `groq · qwen/qwen3.8-27b`, and `Deterministic fallback: Disabled (strict live LLM mode)`.

---

## Groq Free-Tier Rate-Limit Plan (Honest Contingency)
- **Root Constraint (`KI-009`)**: Groq's free on-demand tier enforces `1,000` output tokens/minute (~2 full qualification turns/minute).
- **Mitigation Already Built**: `OpenAICompatibleProvider` automatically parses `Retry-After` headers and `"try again in Xs"` body messages (capped at 12s per retry).
- **Strict Honesty During Live Demo**: With `ALLOW_DETERMINISTIC_FALLBACK=false`, a temporary HTTP 429 **never** silently substitutes rule-based text. Instead, the prospect's message is persisted safely and the inbox shows an explicit amber rate-limit notice telling you to wait ~20–25 seconds and retry.
- **Pacing Rule**: Running Steps 5–7 (`AI Memory`, `Properties`, `Follow-ups`) naturally puts >25 seconds between Arjun's Turn 1 and Turn 2, avoiding 429 entirely. Do **not** spam rapid back-to-back live sends during Q&A.
- **Do Not Accidentally Wipe DB**: Never run `alembic downgrade base` before a demo. `python -m app.db.seed` is idempotent and skips existing records safely.
