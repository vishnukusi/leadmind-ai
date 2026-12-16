# Known Issues & External Dependencies

This file tracks real limitations, open risks, and external setup steps honestly.

## Active Items

| ID | Category | Severity | Description | Resolution / Owner Action |
| --- | --- | --- | --- | --- |
| KI-002 | Hindsight Runtime | **Mandatory (External)** | No live `HINDSIGHT_API_URL` / `HINDSIGHT_API_KEY` is configured in this environment. The adapter uses real `hindsight-client==1.3.2` (`aretain`/`arecall`/`areflect`/`alist_memories`/`adelete_bank`) and degrades honestly when unreachable. Live Hindsight cloud/self-hosted roundtrip has **not** yet been verified. | Connect Hindsight Cloud (`https://api.hindsight.vectorize.io`) with an API key, or increase Colima VM RAM to >=4 GB and run `infrastructure/docker-compose.hindsight.yml` with a Groq API key. |
| KI-003 | LLM Provider Key | External | No `LLM_API_KEY` (Groq / OpenAI) is configured in this environment. When absent and `ALLOW_DETERMINISTIC_FALLBACK=true`, the orchestrator uses the visibly labeled `deterministic_fallback` rule extractor (`rule_extractor_v1`). Live Groq inference has **not** yet been verified. | Set `LLM_API_KEY` (Groq `gsk_...`) in `.env` and re-run Qualification + anti-hallucination checks. |
| KI-004 | WhatsApp Cloud API | External | Official Meta WhatsApp Business Cloud API adapter is implemented with constant-time HMAC-SHA256 verification and duplicate-safe webhook ingestion, but no live Meta credentials are connected. | Configure `WHATSAPP_*` variables with an authorized Meta Business account; simulated channel operates standalone. |
| KI-005 | Band AI Desktop | External | Band AI Desktop app is not installed on this machine. Multi-agent room workflow is documented in `docs/DEVELOPMENT_GUIDE.md`. | Install Band AI Desktop from `https://www.band.ai` when presenting the hackathon workflow. |
| KI-006 | Multi-Tenant Webhook Routing | Low | `POST /api/v1/webhooks/whatsapp` currently routes inbound webhooks to the oldest provisioned organization row. | Before onboarding multiple WhatsApp-connected tenants, map Meta `phone_number_id` to `organization_id` in PostgreSQL. |
| KI-007 | In-Memory Rate Limiter | Low | `SlidingWindowRateLimiter` stores hits per process memory; works for single-replica demos. | Move counters to Redis when scaling horizontally. |
| KI-008 | GitHub Actions Verification | External | `gh` CLI is not installed in this environment, so remote Actions run results cannot be queried automatically from the terminal after pushing. | Open `https://github.com/vishnukusi/leadmind-ai/actions` after push to confirm CI runs pass green. |

## Resolved Items

| ID | Description | Resolution |
| --- | --- | --- |
| KI-001 | Private GitHub repository creation | User created private repo `git@github.com:vishnukusi/leadmind-ai.git` (verified SSH OK + unauthenticated web HTTP 404). `origin` configured and `main`/`develop` pushed. |
