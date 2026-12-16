from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import register_and_login


def test_root_and_health_endpoints(client: TestClient) -> None:
    r_root = client.get("/")
    assert r_root.status_code == 200
    assert r_root.json()["service"] == "LeadMind AI"

    r_live = client.get("/health")
    assert r_live.status_code == 200
    assert r_live.json()["status"] == "ok"

    r_ready = client.get("/health/ready")
    assert r_ready.status_code == 200
    assert r_ready.json()["database"] == "connected"

    r_detail = client.get("/api/v1/health")
    assert r_detail.status_code == 200
    body = r_detail.json()
    assert body["database"]["status"] == "connected"
    assert body["hindsight"]["status"] == "disabled"
    assert body["messaging"]["simulated_enabled"] is True


def test_auth_lifecycle_and_invalid_credentials(client: TestClient) -> None:
    # Unauthenticated access rejected
    assert client.get("/api/v1/leads").status_code == 401

    auth = register_and_login(client, email="owner@urbannest-demo.example.com")
    assert client.get("/api/v1/auth/me", headers=auth["headers"]).status_code == 200

    # Wrong password rejected
    bad = client.post(
        "/api/v1/auth/login",
        json={"email": "owner@urbannest-demo.example.com", "password": "WrongPassword!"},
    )
    assert bad.status_code == 401

    # Duplicate email rejected
    dup = client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Other Org",
            "full_name": "Dup",
            "email": "owner@urbannest-demo.example.com",
            "password": "StrongPassword!1",
        },
    )
    assert dup.status_code == 409


def test_tenant_isolation_prevents_cross_org_access(client: TestClient) -> None:
    org_a = register_and_login(client, org_name="Org A Realty", email="a@org-a.example.com")
    org_b = register_and_login(client, org_name="Org B Realty", email="b@org-b.example.com")

    created = client.post(
        "/api/v1/leads",
        headers=org_a["headers"],
        json={"full_name": "Secret Prospect A", "preferred_location": "Gachibowli", "bedrooms": 3},
    )
    assert created.status_code == 201
    lead_id = created.json()["id"]

    # Org B cannot list, read, update, archive, or access memory of Org A's lead
    assert client.get("/api/v1/leads", headers=org_b["headers"]).json()["total"] == 0
    assert client.get(f"/api/v1/leads/{lead_id}", headers=org_b["headers"]).status_code == 404
    assert (
        client.patch(
            f"/api/v1/leads/{lead_id}",
            headers=org_b["headers"],
            json={"notes": "hijacked"},
        ).status_code
        == 404
    )
    assert client.delete(f"/api/v1/leads/{lead_id}", headers=org_b["headers"]).status_code == 404
    assert (
        client.get(f"/api/v1/memory/leads/{lead_id}/timeline", headers=org_b["headers"]).status_code
        == 404
    )


def test_production_rejects_weak_secret_key() -> None:
    import pytest

    from app.core.config import Settings

    with pytest.raises(ValueError, match="SECRET_KEY"):
        Settings(app_env="production", secret_key="short", debug=False)
