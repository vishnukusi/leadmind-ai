# Development Guide & Band AI Workflow

## Prerequisites
- Python 3.12+ (or `uv`)
- Node.js 20+ and `npm`
- Docker & Docker Compose (on macOS, Colima works cleanly with `colima start`)
- Optional: Groq API key (`LLM_API_KEY`) and Hindsight URL/key (`HINDSIGHT_API_URL`, `HINDSIGHT_API_KEY`)

## Local Demo Accounts (Fictional — UrbanNest Realty)
When `SEED_DEMO_DATA=true` and `python -m app.db.seed` is executed:
- Admin: `admin@urbannest-demo.example.com` / password from `DEMO_ADMIN_PASSWORD` (default in `.env.example`: `UrbanNestDemo!2026`)
- Manager: `manager@urbannest-demo.example.com` / same demo password
- Sales Executive 1: `ananya@urbannest-demo.example.com` / same demo password
- Sales Executive 2: `rohan@urbannest-demo.example.com` / same demo password
- Sales Executive 3: `sneha@urbannest-demo.example.com` / same demo password
- Sales Executive 4: `vikram@urbannest-demo.example.com` / same demo password
- Sales Executive 5: `kavya@urbannest-demo.example.com` / same demo password

*These accounts are strictly fictional demonstration fixtures for local/hackathon use. Never reuse demo passwords in production.*

## Git Branch Strategy
- `main`: stable release branch
- `develop`: integration branch
- `feature/*`: phase-scoped feature branches
- `fix/*`: bug-fix branches

Commit convention: Conventional Commits (`feat(crm): ...`, `fix(memory): ...`, `test(api): ...`).

## Band AI Desktop Workflow (Hackathon Requirement)
[Band AI](https://www.band.ai) Desktop acts as an interaction and coordination layer for distributed coding agents working in shared virtual "Band rooms".

### How LeadMind AI Uses Band Desktop
1. **Install & Authenticate**: Install Band Desktop for macOS/Windows/Linux from `https://www.band.ai` and complete the setup wizard so its local daemon detects installed coding agents (e.g., Claude Code, Cursor, Gemini CLI, Codex).
2. **Create a Project Room**: Create a room named `leadmind-ai` connected to the private GitHub repository `leadmind-ai`.
3. **Coordinate Specializations**: Map distinct agent sessions into the room:
   - *Backend/CRM Agent* (`backend/app/models`, `repositories`, `services`, `api`)
   - *Memory/AI Agent* (`backend/app/memory`, `backend/app/agents`, `HINDSIGHT_MEMORY_DESIGN.md`)
   - *Frontend Agent* (`apps/web`)
   - *QA & Security Reviewer Agent* (`backend/tests`, `docs/SECURITY.md`, CI workflows)
4. **Handoffs & Work Tab**: Agents share context directly in the room, hand off API contract changes (e.g., OpenAPI schema updates -> frontend TypeScript types), request reviews on feature branches before merging into `develop`, and escalate to the human developer only for credential setup, product decisions, or destructive operations.
5. **Current Environment Note**: Band Desktop is not installed in this headless automation environment (tracked in `docs/KNOWN_ISSUES.md` as `KI-005`). All repository structure, docs, and modular boundaries are designed to plug straight into a Band room.
