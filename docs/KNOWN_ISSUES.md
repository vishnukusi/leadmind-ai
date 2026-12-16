# Known Issues & External Dependencies

This file tracks real limitations, open risks, and external setup steps honestly.

## Active Items

| ID | Category | Severity | Description | Resolution / Owner Action |
| --- | --- | --- | --- | --- |
| KI-001 | GitHub Remote | External | `gh` CLI is not installed on this machine and `vishnukusi/leadmind-ai` does not yet exist on GitHub. SSH auth as `vishnukusi` is configured and verified. | Create a **private** repository `leadmind-ai` under `vishnukusi` (via GitHub UI or `gh repo create leadmind-ai --private`), then add `origin` and push `main` and `develop`. |
| KI-002 | Hindsight Runtime | External | No live `HINDSIGHT_API_URL` / `HINDSIGHT_API_KEY` is configured in this environment. The integration uses the real `hindsight-client` SDK against any configured URL and degrades honestly when unreachable. | Connect Hindsight Cloud (`https://api.hindsight.vectorize.io`) or run `infrastructure/docker-compose.hindsight.yml` with a Groq API key. |
| KI-003 | LLM Provider Key | External | No `LLM_API_KEY` (Groq / OpenAI) is set in this environment. When absent and `ALLOW_DETERMINISTIC_FALLBACK=true`, the orchestrator runs a visibly labeled `deterministic_fallback` extractor so flows remain testable offline. | Set `LLM_API_KEY` (e.g., Groq `gsk_...`) in `.env` for real LLM inference. |
| KI-004 | WhatsApp Cloud API | External | Official Meta WhatsApp Business Cloud API adapter is implemented with signature verification and deduplication, but no live Meta credentials are connected. | Configure `WHATSAPP_*` variables in `.env` with an authorized Meta business account; simulated channel works independently. |
| KI-005 | Band AI Desktop | External | Band AI Desktop app is not installed on this machine. Workflow documentation is included in `docs/DEVELOPMENT_GUIDE.md`. | Install Band AI Desktop from `https://www.band.ai` when presenting the hackathon workflow. |
