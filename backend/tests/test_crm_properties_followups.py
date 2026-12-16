from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from tests.conftest import register_and_login


def test_lead_crud_requirement_history_and_archive(client: TestClient) -> None:
    auth = register_and_login(client, email="crm@example.com")
    h = auth["headers"]

    # Create Priya with ₹70L initial budget
    resp = client.post(
        "/api/v1/leads",
        headers=h,
        json={
            "full_name": "Priya Nair",
            "phone": "+91-98480-00102",
            "source_slug": "whatsapp",
            "property_type": "apartment",
            "bedrooms": 2,
            "preferred_location": "Kondapur",
            "budget_max_inr": 7_000_000,
            "preferred_channel": "whatsapp",
        },
    )
    assert resp.status_code == 201
    lead = resp.json()
    lead_id = lead["id"]
    assert lead["memory_bank_id"].startswith("org_")
    assert lead["qualification_score"] > 0

    # Revise budget ₹70L -> ₹75L — history must be preserved!
    upd = client.patch(
        f"/api/v1/leads/{lead_id}",
        headers=h,
        json={
            "budget_max_inr": 7_500_000,
            "site_visit_interest": "Postponed to Saturday",
            "change_reason": "Prospect revised budget upward",
        },
    )
    assert upd.status_code == 200
    detail = upd.json()
    assert detail["budget_max_inr"] == 7_500_000
    history_fields = {r["field_name"] for r in detail["requirement_history"]}
    assert "budget_max_inr" in history_fields
    assert "site_visit_interest" in history_fields
    budget_hist = [r for r in detail["requirement_history"] if r["field_name"] == "budget_max_inr"][
        0
    ]
    assert budget_hist["old_value"] == 7_000_000
    assert budget_hist["new_value"] == 7_500_000

    # Search and filter
    found = client.get("/api/v1/leads?search=Kondapur", headers=h).json()
    assert found["total"] == 1

    # Archive removes from default listing
    arch = client.delete(f"/api/v1/leads/{lead_id}", headers=h)
    assert arch.status_code == 200
    assert client.get("/api/v1/leads", headers=h).json()["total"] == 0
    assert client.get("/api/v1/leads?include_archived=true", headers=h).json()["total"] == 1


def test_property_catalogue_and_deterministic_matching(client: TestClient) -> None:
    auth = register_and_login(client, email="props@example.com")
    h = auth["headers"]

    # Seed two properties: one exact, one over budget
    p1 = client.post(
        "/api/v1/properties",
        headers=h,
        json={
            "code": "KON-201",
            "name": "MetroPark Kondapur",
            "location": "Kondapur",
            "bedrooms": 2,
            "configuration": "2 BHK Apartment",
            "price_min_inr": 6_900_000,
            "price_max_inr": 7_400_000,
            "amenities": ["gym", "clubhouse"],
            "connectivity_info": "2.4 km to HITEC City Metro",
            "possession_date": "Q2 2027",
        },
    )
    assert p1.status_code == 201

    p2 = client.post(
        "/api/v1/properties",
        headers=h,
        json={
            "code": "FIN-301",
            "name": "Sovereign Financial District",
            "location": "Financial District",
            "bedrooms": 3,
            "configuration": "3 BHK Apartment",
            "price_min_inr": 10_500_000,
            "price_max_inr": 11_800_000,
            "possession_date": "Q4 2027",
        },
    )
    assert p2.status_code == 201

    lead = client.post(
        "/api/v1/leads",
        headers=h,
        json={
            "full_name": "Priya",
            "bedrooms": 2,
            "preferred_location": "Kondapur",
            "budget_max_inr": 7_500_000,
            "amenities": ["gym"],
            "connectivity_preferences": "metro connectivity",
        },
    ).json()

    matches = client.get(f"/api/v1/properties/match/{lead['id']}", headers=h).json()
    assert len(matches) == 2
    top = matches[0]
    assert top["property"]["code"] == "KON-201"
    assert top["match_type"] == "exact"
    assert top["within_budget"] is True
    assert any("Kondapur" in r for r in top["reasons"])

    second = matches[1]
    assert second["property"]["code"] == "FIN-301"
    assert second["match_type"] == "approximate"
    assert second["within_budget"] is False
    assert second["budget_delta_inr"] == 3_000_000


def test_followup_idempotency_approval_execution_and_opt_out(client: TestClient) -> None:
    auth = register_and_login(client, email="fu@example.com")
    h = auth["headers"]
    lead = client.post(
        "/api/v1/leads",
        headers=h,
        json={"full_name": "Arjun", "phone": "+91-98480-00101", "preferred_channel": "whatsapp"},
    ).json()
    past = (datetime.now(UTC) - timedelta(hours=1)).isoformat()

    # Duplicate idempotency key must not create duplicate tasks
    r1 = client.post(
        "/api/v1/followups",
        headers=h,
        json={
            "lead_id": lead["id"],
            "title": "Send brochure",
            "reason": "Requested in chat",
            "scheduled_for": past,
            "idempotency_key": "idem-brochure-1",
            "requires_approval": True,
        },
    )
    r2 = client.post(
        "/api/v1/followups",
        headers=h,
        json={
            "lead_id": lead["id"],
            "title": "Send brochure",
            "reason": "Requested in chat",
            "scheduled_for": past,
            "idempotency_key": "idem-brochure-1",
            "requires_approval": True,
        },
    )
    assert r1.status_code == 201 and r2.status_code == 201
    assert r1.json()["id"] == r2.json()["id"]
    task_id = r1.json()["id"]
    assert r1.json()["status"] == "pending_approval"

    # Cannot execute before human approval
    run1 = client.post("/api/v1/followups/run-due", headers=h).json()
    assert run1["checked"] == 0

    # Approve and run due
    app_resp = client.post(
        f"/api/v1/followups/{task_id}/action",
        headers=h,
        json={"action": "approve"},
    )
    assert app_resp.status_code == 200
    assert app_resp.json()["status"] == "scheduled"

    run2 = client.post("/api/v1/followups/run-due", headers=h).json()
    assert run2["completed"] == 1

    # Opt-out prevents scheduling/approving new tasks
    client.patch(f"/api/v1/leads/{lead['id']}", headers=h, json={"opted_out": True})
    opt_task = client.post(
        "/api/v1/followups",
        headers=h,
        json={
            "lead_id": lead["id"],
            "title": "Follow-up after opt-out",
            "reason": "Should auto-cancel",
            "scheduled_for": past,
            "requires_approval": False,
        },
    ).json()
    assert opt_task["status"] == "cancelled"
