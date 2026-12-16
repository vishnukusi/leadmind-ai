# Known Issues & External Dependencies

This file tracks real limitations, open risks, and external setup steps honestly.

## Active Items

| ID | Category | Severity | Description | Resolution / Owner Action |
| --- | --- | --- | --- | --- |
| KI-004 | WhatsApp Cloud API | External | Official Meta WhatsApp Business Cloud API adapter is implemented with constant-time HMAC-SHA256 verification and duplicate-safe webhook ingestion, but no live Meta credentials are connected. | Configure `WHATSAPP_*` variables with an authorized Meta Business account; simulated channel operates standalone and is clearly labeled. |
| KI-005 | Band AI Desktop | External | Band AI Desktop app is not installed on this machine. Multi-agent room workflow is documented in `docs/DEVELOPMENT_GUIDE.md`. | Install Band AI Desktop from `https://www.band.ai` when presenting the hackathon workflow. |
| KI-006 | Multi-Tenant Webhook Routing | Low | `POST /api/v1/webhooks/whatsapp` currently routes inbound webhooks to the oldest provisioned organization row. | Before onboarding multiple WhatsApp-connected tenants, map Meta `phone_number_id` to `organization_id` in PostgreSQL. |
| KI-007 | In-Memory Rate Limiter | Low | `SlidingWindowRateLimiter` stores hits per process memory; works for single-replica demos. | Move counters to Redis when scaling horizontally. |
| KI-008 | GitHub Actions Verification | External | `gh` CLI is not installed and `GITHUB_TOKEN` is unset in this environment, so private repo Actions run logs cannot be queried automatically from the terminal (`curl` returns HTTP 404). | Open `https://github.com/vishnukusi/leadmind-ai/actions` in an authenticated browser to confirm CI runs for `main` and `develop` are green. |
| KI-009 | Groq Free-Tier OTPM Limit | Low | The configured Groq account's `qwen/qwen3.8-27b` on-demand free tier enforces 1,000 output tokens/minute (~2 full qualification turns/minute). `OpenAICompatibleProvider` parses `Retry-After` / `"try again in Xs"` headers (capped at 12s). Local demo `.env` sets `ALLOW_DETERMINISTIC_FALLBACK=false` so rate limits never silently switch to rules. | Space live demo turns ~20–25s apart (walking through AI Memory / Properties / Follow-ups between turns), or upgrade Groq tier for high-volume traffic. |
| KI-011 | Standalone Next.js Static Copy | Operational | Because `apps/web/next.config` uses `output: "standalone"`, running `node .next/standalone/server.js` outside Docker requires copying `.next/static` into `.next/standalone/.next/static` after `npm run build`. | Use `npm run dev` locally, Docker Compose, or run the documented copy step in `docs/DEMO_SCRIPT.md`. |

## Resolved Items

| ID | Description | Resolution |
| --- | --- | --- |
| KI-001 | Private GitHub repository creation | User created private repo `git@github.com:vishnukusi/leadmind-ai.git` (verified SSH OK + unauthenticated web HTTP 404). `origin` configured and `main`/`develop` pushed. |
| KI-002 | Live Hindsight integration | Connected to Hindsight Cloud `v1.3.0` (`https://api.hindsight.vectorize.io`). Verified live `retain`, cross-session `recall`, `reflect`, `list_memories`, tenant/prospect isolation, correction retain, empty-bank HTTP 404 handling (`_is_bank_not_found`), and `delete_bank`. |
| KI-003 | Live Groq LLM integration | Connected to Groq API (`qwen/qwen3.8-27b`). Verified `_coerce_unused_nulls`, HTTP 429 `Retry-After` backoff, Arjun/Priya/Karthik extraction, prompt-injection refusal, and strict no-silent-fallback live demo mode (`ALLOW_DETERMINISTIC_FALLBACK=false`). |
| KI-010 | Literal Markdown `**bold**` markers in chat bubbles & raw `###` reflections | Added pure-React XSS-safe `SafeRichText` in `apps/web/src/components/ui.tsx` (zero `dangerouslySetInnerHTML`, zero HTML parsing). Applied to chat bubbles, Hindsight reflections, ON/OFF comparisons, handoff briefings, and follow-up drafts. Verified in live 14-step run and Playwright XSS regression test (`<img src=x onerror=...>`). |
