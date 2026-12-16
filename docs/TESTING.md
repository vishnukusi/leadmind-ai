# Testing Strategy & Verification Results

## Backend Verification (Executed Locally)
- **Linter & Formatter**: `ruff check app tests ../worker` and `ruff format --check app tests ../worker` — **0 errors, 71 files formatted cleanly**.
- **Database Migrations**: Live **PostgreSQL 16** (`leadmind-db` container) — `alembic upgrade head` -> `downgrade base` -> `upgrade head` succeeded cleanly.
- **Seed Idempotency**: `python -m app.db.seed` executed twice cleanly (`{'organizations': 1, 'executives': 5, 'properties': 7, 'leads': 9}`, second run `{'skipped_existing': 1}`).
- **Automated Test Suite (`pytest -v` on live PostgreSQL 16 `leadmind_test`)**: **11 / 11 passed in 1.34s**:
  - `test_root_and_health_endpoints`
  - `test_auth_lifecycle_and_invalid_credentials`
  - `test_tenant_isolation_prevents_cross_org_access`
  - `test_production_rejects_weak_secret_key`
  - `test_lead_crud_requirement_history_and_archive`
  - `test_property_catalogue_and_deterministic_matching`
  - `test_followup_idempotency_approval_execution_and_opt_out`
  - `test_priya_memory_journey_and_isolation`
  - `test_hindsight_and_llm_outages_fail_honestly`
  - `test_prompt_injection_and_whatsapp_signature_verification`
  - `test_end_to_end_demo_flow_and_analytics`
- **Bug Caught & Fixed During Testing**: `email-validator` 2.4 rejects `.local` / `.test` TLDs (HTTP 422). Migrated demo and test addresses to RFC 2606-compliant `@urbannest-demo.example.com` and `@example.com`, and re-seeded PostgreSQL cleanly.

## Docker Compose Validation
- `docker compose config -q` passed.
- `LLM_API_KEY=... docker compose -f infrastructure/docker-compose.hindsight.yml config -q` passed.

## Frontend Verification
- See latest command output for `tsc --noEmit`, `eslint .`, `next build`, and live browser verification.

## Scenarios Covered (A–H)
- **A (New lead)**, **B (Returning prospect)**, **C (Changed budget/location)**, **D (Follow-up promise & approval)**, **E (Site visit request)**, **F (Human handoff briefing)**, **G (Hindsight unavailable)**, **H (LLM unavailable)** — all covered in automated tests.
