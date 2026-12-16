# Testing Strategy & Verification Results

## Backend Verification (Executed Locally)
- **Linter & Formatter**: `ruff check app tests ../worker` and `ruff format --check app tests ../worker` — clean (0 errors).
- **Database Migrations**: Live **PostgreSQL 16** (`leadmind-db` container) — `alembic downgrade base` -> `upgrade head` verified cleanly (`19` tables including `alembic_version`).
- **Seed Idempotency**: `python -m app.db.seed` executed cleanly (`9` fictional leads, `5` executives, `7` properties).
- **Offline Automated Test Suite (`pytest -m "not live" -v --tb=short` on live PostgreSQL 16 `leadmind_test`)**: **24 / 24 passed** (`2 deselected` live tests):
  - Core API, auth, RBAC, CSRF double-submit bypass regression, tenant isolation, cross-tenant FK injection regression
  - Lead CRUD, requirement history, soft-archive RBAC, deterministic property matching
  - Follow-up idempotency, approval gate, opt-out reschedule block (`409`), frequency limits, worker retry/backoff exhaustion
  - Hindsight SDK contract check, outage honesty, empty-bank HTTP 404 vs wrong-endpoint 404 regression (`_is_bank_not_found`)
  - Groq HTTP 429 `Retry-After` / `"try again in Xs"` backoff & unused schema null coercion regression (`_coerce_unused_nulls`)
  - Secret redaction, inverted-budget rejection, ungrounded property claim guard, prompt-injection fencing
  - WhatsApp webhook HMAC-SHA256 verification & duplicate `processed=0` regression
  - Analytics archived-only zero-count source `LEFT OUTER JOIN` regression, fallback location-change acknowledgment & appointment deduplication
- **CI Separation**: `.github/workflows/ci.yml` and `scripts/verify_all.sh` run `pytest -m "not live"` so automated CI stays deterministic and never burns live API quota.

## Live External Service Verification (`pytest -m live`)
- **Hindsight Cloud `v1.3.0` (`https://api.hindsight.vectorize.io`)** — `test_live_hindsight_retain_recall_reflect_isolation_and_delete` **PASSED**:
  - `retain` Turn 1 (`3166ms`) & Turn 2 (`7281ms`), `recall` across separate provider session (`6` items, `3881ms`), `reflect` (`9679ms`), `list_memories` (`12` units), strict Arjun & Org B bank isolation, correction retain, and cleanup `delete_bank` (`ok=True`).
- **Groq `qwen/qwen3.8-27b`** — `test_live_groq_qualification_and_safety` **PASSED** (`100.52s`, honoring 1,000 OTPM free-tier window):
  - Arjun Rao (`2239ms`), Priya Nair (`25710ms`), Karthik Reddy (`26321ms`), plus prompt-injection refusal (`I cannot promise discounts or reserve specific unit numbers...`).
- **Live Full-Stack E2E (PostgreSQL 16 + Hindsight Cloud v1.3.0 + Groq `qwen/qwen3.8-27b` + Next.js 15)**:
  - `GET /api/v1/health`: `database: connected`, `hindsight: connected` (`v1.3.0`), `llm: configured` (`groq / qwen/qwen3.8-27b`).
  - 2-turn conversation for temporary prospect *"Live Verify Priya"*: Turn 1 retained to Hindsight Cloud (`3786ms`) and replied via Groq; Turn 2 recalled **5 live memories** (`2085ms`), retained updated facts (`4538ms`), and updated structured profile (`₹70L → ₹75L`, `Saturday`).
  - Caught & fixed empty-bank HTTP 404 false warning on brand-new leads; verified `EMPTY_BANK_TIMELINE_STATUS: success error: None memories: 0`.
  - Live `reflect` (`5925ms`) and `compare` (`HINDSIGHT_STATUS: success`) verified; temporary Hindsight Cloud bank deleted (`DELETE_BANK: 200 success`) and dev DB reset cleanly to 9 seeded leads.
  - Playwright screenshots captured across `/`, `/conversations`, `/settings`, and `/memory` (`13` live recalled memories displayed): `CONSOLE_ERRORS: []`, `BAD_NETWORK: []`.

## Docker Compose & Frontend Verification
- `eslint .`, `tsc --noEmit`, `next build`, `worker/worker.py` syntax check, `docker compose config -q`, and `infrastructure/docker-compose.hindsight.yml config -q` are executed via `./scripts/verify_all.sh`.

## Scenarios Covered (A–H)
- **A (New lead)**, **B (Returning prospect)**, **C (Changed budget/location)**, **D (Follow-up promise & approval)**, **E (Site visit request)**, **F (Human handoff briefing)**, **G (Hindsight unavailable)**, **H (LLM unavailable)** — all covered in automated tests, with **B/C/E** additionally verified live against Hindsight Cloud v1.3.0 + Groq `qwen/qwen3.8-27b`.
