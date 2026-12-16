# Deployment Guide — LeadMind AI

## Recommended Production Topology
- **Frontend (`apps/web`)**: Vercel (Root directory `apps/web`, env `NEXT_PUBLIC_API_URL=https://api.your-domain.com`)
- **Backend (`backend/`)**: Render Web Service (Docker build from `backend/Dockerfile`)
- **Worker (`worker/`)**: Render Background Worker (Docker build from `worker/Dockerfile`)
- **Database**: Managed PostgreSQL 16 (Render Postgres, Neon, or Supabase)
- **Persistent Memory**: Hindsight Cloud (`https://api.hindsight.vectorize.io`) or dedicated self-hosted Hindsight container (`infrastructure/docker-compose.hindsight.yml` with >=2 GB RAM)

## Required Production Environment Variables
- `APP_ENV=production`
- `DEBUG=false`
- `SECRET_KEY` (minimum 32 random chars — enforced by Pydantic validator on startup)
- `DATABASE_URL` (`postgresql+psycopg://...`)
- `CORS_ORIGINS` (exact HTTPS origin of frontend, no wildcard)
- `COOKIE_SECURE=true`, `COOKIE_SAMESITE=lax`
- `HINDSIGHT_ENABLED=true`, `HINDSIGHT_API_URL`, `HINDSIGHT_API_KEY`
- `LLM_PROVIDER=groq`, `LLM_API_KEY`, `LLM_MODEL=llama-3.3-70b-versatile`
- `ALLOW_DETERMINISTIC_FALLBACK=false` (recommended in production so AI outages never masquerade as replies)
- Optional: `WHATSAPP_ENABLED=true`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`

## Pre-Deployment Checklist
1. Push verified `main` branch to the **private** GitHub repository `leadmind-ai` and confirm GitHub Actions CI passes.
2. Run `alembic upgrade head` against production PostgreSQL (automated in `backend/Dockerfile` entrypoint).
3. Verify `GET /health/ready` returns `200` and `GET /api/v1/health` shows `database: connected` and `hindsight: connected`.
4. Confirm HTTPS, strict CORS, and `DEMO_ADMIN_PASSWORD` is never set with weak defaults in production.

*Note: No cloud deployment has been performed in this local environment because cloud account authorization is not connected.*
