#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> Backend lint & format"
(cd backend && .venv/bin/ruff check app tests ../worker && .venv/bin/ruff format --check app tests ../worker)

echo "==> Backend tests"
(cd backend && .venv/bin/pytest -m "not live" -v --tb=short)

echo "==> Worker syntax check"
backend/.venv/bin/python -m py_compile worker/worker.py

echo "==> Frontend lint, typecheck, and build"
(cd apps/web && npm run lint && npm run typecheck && npm run build)

echo "==> Docker Compose validation"
docker compose config -q
LLM_API_KEY=dummy_placeholder_for_syntax_check docker compose -f infrastructure/docker-compose.hindsight.yml config -q

echo "==> All checks passed!"
