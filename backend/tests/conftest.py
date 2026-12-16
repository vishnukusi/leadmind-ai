from __future__ import annotations

import os
from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session, sessionmaker

# Configure deterministic test environment before importing app
os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault("SECRET_KEY", "pytest-secret-key-at-least-32-chars-long-0123456789")
os.environ.setdefault("HINDSIGHT_ENABLED", "false")
os.environ.setdefault("LLM_PROVIDER", "disabled")
os.environ.setdefault("ALLOW_DETERMINISTIC_FALLBACK", "true")
os.environ.setdefault("RATE_LIMIT_ENABLED", "false")

from app.core.config import get_settings  # noqa: E402
from app.core.database import get_db, reset_db_state  # noqa: E402
from app.core.rate_limit import rate_limiter  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models import Base  # noqa: E402

TEST_DB_URL = os.environ.get(
    "TEST_DATABASE_URL",
    os.environ.get(
        "DATABASE_URL",
        "postgresql+psycopg://leadmind:leadmind_dev_password_change_me@localhost:5432/leadmind_test",
    ),
)


@pytest.fixture(scope="session")
def test_engine():
    engine = create_engine(
        TEST_DB_URL,
        future=True,
        connect_args={"check_same_thread": False} if TEST_DB_URL.startswith("sqlite") else {},
    )
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    reset_db_state(engine)
    yield engine
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture()
def db_session(test_engine) -> Generator[Session, None, None]:
    # Clean tables between tests while preserving schema
    with test_engine.begin() as conn:
        if test_engine.dialect.name == "postgresql":
            tables = ", ".join(f'"{t.name}"' for t in reversed(Base.metadata.sorted_tables))
            conn.execute(text(f"TRUNCATE TABLE {tables} RESTART IDENTITY CASCADE"))
        else:
            for t in reversed(Base.metadata.sorted_tables):
                conn.execute(t.delete())

    session_local = sessionmaker(
        bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False
    )
    session = session_local()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    get_settings.cache_clear()
    rate_limiter.reset()
    app = create_app()

    def _override_db():
        yield db_session

    app.dependency_overrides[get_db] = _override_db
    with TestClient(app) as tc:
        yield tc
    app.dependency_overrides.clear()


def register_and_login(
    client: TestClient,
    *,
    org_name: str = "UrbanNest Test",
    full_name: str = "Admin User",
    email: str = "admin@example.com",
    password: str = "StrongPass!2026",
) -> dict:
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": org_name,
            "full_name": full_name,
            "email": email,
            "password": password,
        },
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    return {
        "token": data["access_token"],
        "headers": {"Authorization": f"Bearer {data['access_token']}"},
        "user": data["user"],
        "org": data["organization"],
    }
