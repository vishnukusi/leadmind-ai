# Security Review & Controls — LeadMind AI

## Implemented Controls
1. **Authentication**: Argon2id password hashing via `pwdlib[argon2]`; short-lived HS256 JWT tokens (`PyJWT`); HttpOnly + SameSite cookie option alongside Bearer header; weak/short `SECRET_KEY` rejected on startup in `production`.
2. **Authorization & RBAC**: Role enforcement via `require_roles("admin", "manager")` on destructive/policy endpoints (`DELETE /memory/leads/{id}/bank`, `PATCH /settings/policy`).
3. **Tenant Isolation**: Every ORM query filters explicitly on `organization_id == user.organization_id`. Verified by `test_tenant_isolation_prevents_cross_org_access`.
4. **CSRF Defense**: Double-submit `leadmind_csrf_token` / `X-CSRF-Token` enforced on mutating cookie-authenticated requests.
5. **Rate Limiting**: Thread-safe sliding-window limiter (`rate_limit.py`) with tighter limits on `/api/v1/auth/*`.
6. **Input & Output Safety**: Pydantic v2 validation on every payload; parameterized SQLAlchemy queries (zero string SQL interpolation); security response headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`); prompt-injection fencing and outbound discount/reservation guard in `app/agents/safety.py`.
7. **Webhook Verification**: Official Meta `X-Hub-Signature-256` constant-time HMAC-SHA256 verification (`hmac.compare_digest`).
8. **Data Minimization & Compliance**: Explicit `consent_records`, inbound `STOP` opt-out handler, auto-cancellation of follow-ups for opted-out leads, soft-archive instead of silent deletion, Hindsight bank wipe endpoint.
9. **Audit Logging**: `audit_events`, `memory_operation_logs`, `memory_annotations`, `agent_activity_logs`, `lead_requirement_history`.

## Remaining Risks / Production Recommendations
- Replace in-memory `SlidingWindowRateLimiter` with Redis when scaling beyond a single backend replica.
- Enable `COOKIE_SECURE=true` behind HTTPS termination in production.
- Add token revocation list (or refresh rotation) in Redis/PostgreSQL for immediate session invalidation.
- Supply real `SECRET_KEY`, `LLM_API_KEY`, `HINDSIGHT_API_KEY`, and managed DB credentials via secret manager — never commit `.env`.
- Note: `npm audit` / container vulnerability scanning should run in CI once connected to GitHub.
