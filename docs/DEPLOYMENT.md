# Deployment Guide — LeadMind AI

## Staging topology

The staging target is Vercel + Render + Neon:

- **Frontend:** Vercel project rooted at `apps/web`.
- **API:** Render Docker web service built from `backend/Dockerfile`.
- **Worker:** Separate Render background worker built from `worker/Dockerfile`.
- **Database:** Dedicated Neon staging branch/database. Do not reuse production data.
- **External services:** Hindsight Cloud and Groq using staging credentials where available.

The repository contains a Render Blueprint at `render.yaml`. It defines the API and worker with auto-deploy disabled. Adding this Blueprint to Render is a separate, explicit dashboard action; merely merging the file does not create or deploy cloud resources.

## Staging deployment order

1. Create a dedicated Neon staging branch/database.
2. Copy the Neon pooled connection URL into Render `DATABASE_URL`. Use the direct (non-pooled) URL for `MIGRATION_DATABASE_URL`.
3. Configure the Render Blueprint's unsynced secrets and exact Vercel staging origin.
4. Configure Vercel with root directory `apps/web`, framework Next.js, install command `npm ci`, build command `npm run build`, and `NEXT_PUBLIC_API_URL` set to the Render API URL. Set the variable in the Preview environment used for staging.
5. Confirm the Vercel deployment origin and Render CORS value match exactly (scheme + host, no path or trailing slash).
6. Review the Render service settings and environment variables. Only then manually deploy the API and worker, in that order.
7. Verify `GET /health/ready`, sign-in/session cookies, CSRF protection, database migrations, worker logs, Hindsight health, and a real staging LLM request.
8. Keep WhatsApp disabled until Meta credentials, webhook configuration, tenant routing, and opt-in behavior have been verified.

## Render Blueprint

`render.yaml` defines:

- `leadmind-staging-api`: Docker web service, health check at `/health/ready`, port 8000, and pre-deploy migration command `alembic upgrade head`.
- `leadmind-staging-worker`: independent Docker background worker.
- `autoDeploy: false`: prevents a push/merge from automatically deploying these services.

The API image no longer runs Alembic during container startup. Render's pre-deploy command runs migrations once before the new web service version is deployed. The worker does not run migrations.

## Environment variables

Configure secrets in Render's dashboard; do not commit them or paste them into source control.

### API and worker

| Variable | Staging value |
|---|---|
| `APP_ENV` | `staging` |
| `DEBUG` | `false` |
| `SECRET_KEY` | Unique high-entropy secret, at least 32 characters |
| `COOKIE_SECURE` | `true` |
| `COOKIE_SAMESITE` | `none` for separate Vercel/Render site domains; see cookie note below |
| `CORS_ORIGINS` | Exact HTTPS Vercel staging origin on API |
| `DATABASE_URL` | Neon pooled URL using `postgresql+psycopg://` |
| `MIGRATION_DATABASE_URL` | Neon direct URL using `postgresql+psycopg://` |
| `DB_POOL_SIZE` | `3` |
| `DB_MAX_OVERFLOW` | `2` |
| `ALLOW_PUBLIC_REGISTRATION` | `false` |
| `HINDSIGHT_ENABLED` | `true` |
| `HINDSIGHT_API_URL` | `https://api.hindsight.vectorize.io` |
| `HINDSIGHT_API_KEY` | Staging Hindsight credential |
| `LLM_PROVIDER` | `groq` |
| `LLM_API_KEY` | Staging Groq credential |
| `LLM_MODEL` | `qwen/qwen3.8-27b` |
| `ALLOW_DETERMINISTIC_FALLBACK` | `false` |
| `SEED_DEMO_DATA` | `false` |
| `WHATSAPP_ENABLED` | `false` initially |

Use the same `SECRET_KEY`, `DATABASE_URL`, Hindsight and LLM credentials for the API and worker. The worker also needs the database and integration settings, but does not need a public CORS origin.

### Vercel

| Setting | Value |
|---|---|
| Root directory | `apps/web` |
| Framework | Next.js |
| Install command | `npm ci` |
| Build command | `npm run build` |
| `NEXT_PUBLIC_API_URL` | Render staging API URL |
| Environment | Preview (or the explicitly designated staging environment) |

`NEXT_PUBLIC_API_URL` is embedded into the frontend build; changing it requires a new Vercel deployment.

## Cross-origin cookie authentication

The frontend uses credentialed fetch requests and HttpOnly cookies. If the Vercel and Render default domains are used, they are cross-site. In that case cookies require `COOKIE_SECURE=true` and `COOKIE_SAMESITE=none`, and the API must allow the exact frontend origin with credentials.

Some browsers or privacy settings block third-party cookies even with `SameSite=None`. For reliable staging and production authentication, prefer custom subdomains under the same registrable domain (for example, `app-staging.example.com` and `api-staging.example.com`). With same-site subdomains, `SameSite=Lax` can generally be used while CORS remains restricted to the exact frontend origin. Test login, refresh/session restoration, CSRF-protected writes, and logout in the target browsers before accepting staging.

## Database and migrations

The application uses the Neon pooled URL for normal API/worker connections. Alembic uses `MIGRATION_DATABASE_URL` when set, falling back to `DATABASE_URL` for local development and CI. Use the direct Neon endpoint for migrations; do not use a transaction-pooler URL for DDL migrations.

The Render API's pre-deploy command is `alembic upgrade head`. The API container startup only launches Uvicorn, avoiding concurrent migrations if multiple instances are ever introduced.

## Operational constraints

- Keep the staging API at **one instance** while the rate limiter uses in-memory storage. Before scaling, add a shared rate limiter or gateway-level protection.
- Keep the worker as a separate persistent Render Background Worker; do not combine it with the API process.
- Keep public registration disabled until email verification is implemented.
- Keep demo seeding disabled in staging unless a deliberate, reviewed staging seed procedure is introduced.
- Keep WhatsApp disabled until real Meta credentials and webhook behavior are explicitly tested.
- Configure Neon backups/restore expectations before storing non-disposable staging data.
- Do not use staging credentials or data in production.

## Pre-deployment verification checklist

- [ ] Render Blueprint reviewed; auto-deploy remains disabled.
- [ ] Neon staging database created; pooled and direct URLs verified.
- [ ] Render secrets configured without committing values.
- [ ] Vercel Preview environment points to the Render staging API.
- [ ] CORS origin exactly matches the Vercel staging origin.
- [ ] Cookie behavior tested across supported browsers.
- [ ] CI passes on the deployment branch.
- [ ] Alembic migration succeeds against the Neon staging database.
- [ ] API readiness returns HTTP 200.
- [ ] Worker starts and processes a safe staging test job.
- [ ] Hindsight and Groq integrations are reachable.
- [ ] WhatsApp remains disabled unless separately approved and tested.

## Production

Production must use separate Vercel, Render, Neon, Hindsight, and LLM configuration and credentials. Do not promote staging secrets or staging data. For production, use a stable custom frontend/API domain arrangement, exact HTTPS CORS, secure cookies, backups, monitoring, a rollback plan, and shared rate limiting before horizontal scaling.
