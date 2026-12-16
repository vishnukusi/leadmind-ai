# API Reference — LeadMind AI REST API (`/api/v1`)

Interactive OpenAPI docs available in non-production environments at `http://localhost:8000/docs`.

## Health (Public)
- `GET /` — Service metadata & demo domain notice
- `GET /health` — Liveness probe
- `GET /health/ready` — Readiness probe (verifies real PostgreSQL `SELECT 1`; returns `503` if DB unreachable)
- `GET /api/v1/health` — Full status of PostgreSQL, Hindsight, LLM provider, and messaging channels

## Auth (`/api/v1/auth`)
- `POST /login` — Authenticates email/password, sets HttpOnly JWT cookie + CSRF cookie, returns Bearer token
- `POST /register` — Creates isolated tenant organization + admin user + default lead sources
- `POST /logout` — Clears auth & CSRF cookies
- `GET /me` — Current authenticated user & organization

## Leads (`/api/v1/leads`)
- `GET /sources`, `GET /executives`
- `GET /leads` — Paginated, tenant-scoped list (`search`, `status`, `assigned_exec_id`, `source_id`, `include_archived`)
- `POST /leads` — Create lead + initial consent record + deterministic `memory_bank_id`
- `GET /leads/{id}` — Lead detail + `requirement_history` + `consent_records`
- `PATCH /leads/{id}` — Update structured fields; tracks every requirement change in `lead_requirement_history`
- `DELETE /leads/{id}` — Safe soft-archive (`archived_at`)

## Conversations & Agent (`/api/v1/conversations`)
- `GET /`, `POST /`, `GET /{id}`
- `POST /{id}/messages` — Runs the 8-step `AgentOrchestrator` (`memory_enabled`, `auto_reply`, `sender_type`, `external_message_id`)
- `POST /leads/{lead_id}/compare` — Dry-run side-by-side comparison (`memory_enabled=true` vs `false`)

## Hindsight Memory (`/api/v1/memory`)
- `GET /health` — Live Hindsight version probe via `hindsight-client`
- `GET /operations` — Real telemetry feed (`retain`, `recall`, `reflect`, `list`, `delete`)
- `GET /leads/{lead_id}/timeline` — Stored Hindsight units, PG requirement changes, annotations, ops
- `POST /leads/{lead_id}/retain`, `/recall`, `/reflect`, `/corrections`
- `DELETE /leads/{lead_id}/bank` — Admin/Manager only

## Follow-ups, Properties, Handoffs, Analytics, Settings, Webhooks
- `GET|POST /api/v1/followups`, `POST /followups/{id}/action`, `POST /followups/run-due`, `GET|POST /followups/appointments`
- `GET|POST /api/v1/properties`, `GET /properties/{id}`, `GET /properties/match/{lead_id}`
- `GET|POST /api/v1/handoffs`, `PATCH /handoffs/{id}`
- `GET /api/v1/analytics/dashboard`, `/activity`, `/audit`
- `GET /api/v1/settings`, `PATCH /settings/policy` (Admin/Manager only)
- `GET|POST /api/v1/webhooks/whatsapp` — Official Meta WhatsApp Cloud API verification + HMAC-SHA256 verified ingestion
