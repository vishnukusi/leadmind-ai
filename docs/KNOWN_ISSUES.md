# Known Issues & External Dependencies

This file tracks real limitations, open risks, and external setup steps honestly.

## Active Items

| ID | Category | Severity | Description | Resolution / Owner Action |
| --- | --- | --- | --- | --- |
| KI-004 | WhatsApp Cloud API | External | Official Meta WhatsApp Business Cloud API adapter is implemented with constant-time HMAC-SHA256 verification and duplicate-safe webhook ingestion, but no live Meta credentials are connected. | Configure `WHATSAPP_*` variables with an authorized Meta Business account; simulated channel operates standalone. |
| KI-005 | Band AI Desktop | External | Band AI Desktop app is not installed on this machine. Multi-agent room workflow is documented in `docs/DEVELOPMENT_GUIDE.md`. | Install Band AI Desktop from `https://www.band.ai` when presenting the hackathon workflow. |
| KI-006 | Multi-Tenant Webhook Routing | Low | `POST /api/v1/webhooks/whatsapp` currently routes inbound webhooks to the oldest provisioned organization row. | Before onboarding multiple WhatsApp-connected tenants, map Meta `phone_number_id` to `organization_id` in PostgreSQL. |
| KI-007 | In-Memory Rate Limiter | Low | `SlidingWindowRateLimiter` stores hits per process memory; works for single-replica demos. | Move counters to Redis when scaling horizontally. |
| KI-008 | GitHub Actions Verification | External | `gh` CLI is not installed in this environment, so remote Actions run results cannot be queried automatically from the terminal after pushing. | Open `https://github.com/vishnukusi/leadmind-ai/actions` after push to confirm CI runs pass green. |
| KI-009 | Groq Free-Tier OTPM Limit | Low | The configured Groq account's `qwen/qwen3.8-27b` on-demand free tier has a 1,000 output tokens/minute (OTPM) limit (~2 full qualification turns/minute). `OpenAICompatibleProvider` now parses `Retry-After` / `"try again in Xs"` headers (capped at 12s) and retries cleanly, which handles occasional bursts but rapid back-to-back turns can wait ~20s. | Space live demo turns ~20–25s apart on free tier, or upgrade Groq tier for high-volume traffic. |
| KI-010 | Markdown Formatting in Chat Bubbles | Cosmetic | Live Groq responses occasionally include `**bold**` markers, which render as literal asterisks inside the plain-text conversation bubble (`apps/web/src/app/(app)/conversations/page.tsx`). | Safe text-only rendering prevents XSS; optionally render `**bold**` safely via React nodes in a future polish pass. |

## Resolved Items

| ID | Description | Resolution |
| --- | --- | --- |
| KI-001 | Private GitHub repository creation | User created private repo `git@github.com:vishnukusi/leadmind-ai.git` (verified SSH OK + unauthenticated web HTTP 404). `origin` configured and `main`/`develop` pushed. |
| KI-002 | Live Hindsight integration | Connected to Hindsight Cloud `v1.3.0` (`https://api.hindsight.vectorize.io`) via `.env`. Passed `test_live_hindsight_retain_recall_reflect_isolation_and_delete` and full-stack UI verification (`retain`, `recall` 5–13 memories, `reflect`, `list_memories`, tenant/prospect isolation, correction retain, `delete_bank`). Fixed brand-new empty bank HTTP 404 (`_is_bank_not_found`) so uninitialized prospects return empty results instead of a false outage warning. |
| KI-003 | Live Groq LLM integration | Connected to Groq API via `.env`. Discovered `llama-3.3-70b-versatile` returns HTTP 404 on this account; switched default to `qwen/qwen3.8-27b`. Added `_coerce_unused_nulls` for unused schema fields and `Retry-After` / `"try again in Xs"` HTTP 429 backoff. Passed `test_live_groq_qualification_and_safety` (Arjun, Priya, Karthik + prompt-injection refusal) and full-stack 2-turn conversation with live Hindsight Cloud recall. |
