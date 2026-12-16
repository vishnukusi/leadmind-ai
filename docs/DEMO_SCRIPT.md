# Hackathon Demo Script — UrbanNest Realty (Fictional Data)

## 60-Second Core Demo
1. **Login** (`/login`) — Click **Fill Demo** (`admin@urbannest-demo.example.com`) and sign in. Point out the live `DB · Connected`, `Hindsight`, and `LLM` status pills in the header.
2. **Overview** (`/`) — Highlight real PostgreSQL metrics, pipeline chart, follow-ups awaiting approval, and fictional UrbanNest Realty banner.
3. **AI Memory — Memory ON vs OFF** (`/memory`) — Select **Priya Nair** (2 BHK, Kondapur, revised ₹70L -> ₹75L, prefers WhatsApp, visit postponed to Saturday). Click **Run Comparison**:
   - *With Memory*: remembers 2 BHK Kondapur, ₹75L budget, Saturday visit, and grounds property matches directly in UrbanNest demo inventory.
   - *Without Memory*: restarts generic discovery questions from scratch!
4. **Live Conversation & Requirement Evolution** (`/conversations`) — Select **Arjun Rao** (3 BHK, Gachibowli, ₹85L, 30-day timeline). Send:
   > *"Actually switch location to Kokapet. Can you show available properties and schedule a site visit on Sunday?"*
   Watch: location updates to Kokapet (while preserving Gachibowli in Requirement History!), property match surfaces *UrbanNest Lakeview Residences Kokapet*, and a site-visit appointment + human handoff briefing are automatically created!
5. **Human Handoff Briefing** (`/handoffs`) — Open Arjun's new briefing showing changed requirements, conversation summary, recommended next action, and assignment controls.

## Deep Technical Walkthrough Additions
- Show **Lead Detail** (`/leads/[id]`) immutable `lead_requirement_history` for Priya (₹70L -> ₹75L) and Arjun (Gachibowli -> Kokapet).
- Show **Follow-ups** (`/follow-ups`) human approval gate (`pending_approval` -> `Approve & Schedule` -> `Run Due Tasks`).
- Show **Properties** (`/properties`) deterministic matcher with exact vs approximate labels and INR budget deltas.
- Show **Memory Telemetry** (`/memory` bottom table): honest `unavailable`/`disabled` statuses when Hindsight isn't configured — proving zero fabricated memory calls!
- Show **Tests & CI**: `pytest -v` (11/11 passing on PostgreSQL 16), `ruff`, `tsc --noEmit`, `eslint`, `next build`, and `.github/workflows/ci.yml`.
