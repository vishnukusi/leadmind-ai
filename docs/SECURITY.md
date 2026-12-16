# Security Review & Controls — LeadMind AI

## Implemented Controls (Remediated in `fix/critical-audit-findings`)
1. **Authentication & Cookie-Only Frontend (`L-05`, `L-06`)**:
   - Argon2id password hashing via `pwdlib[argon2]`; short-lived HS256 JWT tokens (`PyJWT`) issued in `HttpOnly`, `SameSite=Lax` cookies (`COOKIE_SECURE=true` enforced in `production`/`staging`).
   - Frontend (`apps/web/src/lib/api.ts`, `auth-provider.tsx`) **never** stores JWTs in `localStorage` or injects `Authorization: Bearer` headers; all requests use `credentials: "include"`.
   - Login is **workspace-aware** (`organization_slug` + `email` + `password`) with timing-equalized dummy Argon2 verification and generic error messages (`"Invalid workspace, email, or password."`).
   - Public workspace registration is gated by `ALLOW_PUBLIC_REGISTRATION` (recommended `false` in production until email verification is configured).
2. **Fail-Closed Production Configuration (`L-04`)**:
   - `production` / `staging` startup rejects missing, short (`< 32` chars), low-entropy, or placeholder `SECRET_KEY` values, `COOKIE_SECURE=false`, wildcard `CORS_ORIGINS="*"`, and `DEBUG=true`.
   - Development/test environments generate an ephemeral key with a warning log when `SECRET_KEY` is omitted.
3. **CSRF Defense**: Double-submit `leadmind_csrf_token` / `X-CSRF-Token` enforced in constant time on all mutating cookie-authenticated requests.
4. **Authorization & RBAC**: Role enforcement via `require_roles("admin", "manager")` on destructive, property creation, WhatsApp config, outbox drain, and policy endpoints.
5. **Multi-Tenant Isolation (`L-01` + DB Composite FKs)**:
   - Every ORM query filters explicitly on `organization_id`.
   - Composite PostgreSQL foreign keys (`fk_conv_org_lead`, `fk_msg_org_conv`, `fk_msg_org_lead`, `fk_followup_org_lead`, `fk_appt_org_lead`, `fk_handoff_org_lead`, `fk_outbox_org_conv`, `fk_outbox_org_lead`) enforce tenant consistency at the database layer.
   - Inbound WhatsApp Cloud API webhooks (`POST /api/v1/webhooks/whatsapp`) resolve the tenant **strictly** via `metadata.phone_number_id` mapped in `organization_whatsapp_configs` (never falling back to any global/oldest org and never trusting sender-supplied org IDs). Unknown or missing `phone_number_id`s are rejected (`404`).
   - Optional per-org tokens reference allowlisted `WHATSAPP_TOKEN_*` env vars — no raw Meta tokens are stored in PostgreSQL.
6. **Reliable Delivery & Concurrency (`L-02`, `L-03`)**:
   - Immediate AI WhatsApp replies (and compliance opt-out acknowledgements) are persisted atomically to the `outbound_messages` transactional outbox and delivered via `SELECT ... FOR UPDATE SKIP LOCKED`, with retry/backoff for transient failures (`408`/`429`/`5xx`/network) and explicit `failed` state for permanent failures.
   - Scheduled follow-ups use atomic PostgreSQL row claiming (`status="processing"`, `claimed_at`, `claimed_by`, `claim_token`, `SKIP LOCKED`), stale-claim recovery after worker crashes, and duplicate-send guards.
7. **Health Endpoint Hardening & Rate Limiting**:
   - `/health/ready` never leaks raw database exception strings.
   - Unauthenticated `/api/v1/health` returns coarse component statuses only (no endpoints, versions, model names, or error details).
   - Thread-safe sliding-window rate limiter enforces tighter caps on `/api/v1/auth/login` and `/register`.
8. **Input, Output & Agent Safety**:
   - Pydantic v2 validation, parameterized SQLAlchemy queries, security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`), pure-React `SafeRichText` rendering (zero `dangerouslySetInnerHTML`), prompt-injection fencing, outbound safety guards, and property `is_demo_data` defaulting to `false` (`L-07`).

## Remaining Risks / Production Recommendations
- **In-memory rate limiter**: `SlidingWindowRateLimiter` (`RATE_LIMIT_BACKEND=memory`) is valid only for **single-replica** deployments. Before scaling horizontally, move counters to Redis or enforce rate limits at the API gateway / reverse proxy.
- **Email verification for public signup**: Keep `ALLOW_PUBLIC_REGISTRATION=false` in production until an email verification provider (e.g., SES/Postmark) is integrated.
- **Token revocation**: Add a JWT `jti` revocation list in Redis/PostgreSQL if immediate server-side logout/session invalidation before token expiry is required.
- **Secrets management**: Supply `SECRET_KEY`, `LLM_API_KEY`, `HINDSIGHT_API_KEY`, `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN` / `WHATSAPP_TOKEN_*`, and managed DB credentials via secret manager — never commit `.env`.
