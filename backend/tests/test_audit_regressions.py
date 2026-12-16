from __future__ import annotations

import hashlib
import hmac
import inspect
import json
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient
from hindsight_client import Hindsight
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.orchestrator import AgentOrchestrator
from app.agents.tools import ExtractedRequirements
from app.core.config import Settings
from app.core.security import AUTH_COOKIE_NAME, CSRF_COOKIE_NAME, hash_password
from app.memory.hindsight_client import HindsightMemoryProvider
from app.memory.service import MemoryService
from app.models import Appointment, AuditEvent, Lead, SalesExecutive, User
from app.services.followup_service import check_contact_policy, process_due_followups
from app.services.llm.base import LLMResponse
from app.services.llm.openai_compat import OpenAICompatibleProvider, _redact_secret
from tests.conftest import register_and_login


def test_csrf_bypass_blocked_when_csrf_cookie_missing_or_mismatched(client: TestClient) -> None:
    auth = register_and_login(client, email="csrf@example.com")
    # Re-login via cookie only (no Authorization header)
    login = client.post(
        "/api/v1/auth/login",
        json={
            "organization_slug": auth["org"]["slug"],
            "email": "csrf@example.com",
            "password": "StrongPass!2026",
        },
    )
    assert login.status_code == 200
    auth_cookie = login.cookies[AUTH_COOKIE_NAME]
    csrf_cookie = login.cookies[CSRF_COOKIE_NAME]

    # 1. Cookie auth with missing CSRF cookie MUST be rejected (previous bug bypassed check!)
    client.cookies.clear()
    client.cookies.set(AUTH_COOKIE_NAME, auth_cookie)
    r_missing = client.post("/api/v1/leads", json={"full_name": "CSRF Attack 1"})
    assert r_missing.status_code == 403

    # 2. Cookie auth with mismatched CSRF header MUST be rejected
    client.cookies.set(CSRF_COOKIE_NAME, csrf_cookie)
    r_bad = client.post(
        "/api/v1/leads",
        headers={"X-CSRF-Token": "wrong-token"},
        json={"full_name": "CSRF Attack 2"},
    )
    assert r_bad.status_code == 403

    # 3. Cookie auth with matching CSRF header MUST succeed
    r_ok = client.post(
        "/api/v1/leads",
        headers={"X-CSRF-Token": csrf_cookie},
        json={"full_name": "Legit Cookie Lead"},
    )
    assert r_ok.status_code == 201


def test_rbac_blocks_sales_exec_from_admin_manager_actions(
    client: TestClient, db_session: Session
) -> None:
    admin = register_and_login(client, email="rbac-admin@example.com")
    org_id = uuid.UUID(admin["org"]["id"])

    exec_user = User(
        organization_id=org_id,
        email="exec-rbac@example.com",
        full_name="Exec Tester",
        password_hash=hash_password("ExecPass!2026"),
        role="sales_exec",
        is_active=True,
    )
    db_session.add(exec_user)
    db_session.flush()
    db_session.add(
        SalesExecutive(
            organization_id=org_id,
            user_id=exec_user.id,
            display_name="Exec Tester",
            territory="Kondapur",
        )
    )
    db_session.commit()

    lead_id = client.post(
        "/api/v1/leads",
        headers=admin["headers"],
        json={"full_name": "Protected Lead"},
    ).json()["id"]

    exec_login = client.post(
        "/api/v1/auth/login",
        json={
            "organization_slug": admin["org"]["slug"],
            "email": "exec-rbac@example.com",
            "password": "ExecPass!2026",
        },
    ).json()
    eh = {"Authorization": f"Bearer {exec_login['access_token']}"}

    # Allowed: read & match & create leads
    assert client.get("/api/v1/leads", headers=eh).status_code == 200
    assert client.get(f"/api/v1/properties/match/{lead_id}", headers=eh).status_code == 200

    # Forbidden for sales_exec: archive lead, create property, view org audit, wipe memory bank, update policy
    assert client.delete(f"/api/v1/leads/{lead_id}", headers=eh).status_code == 403
    assert (
        client.post(
            "/api/v1/properties",
            headers=eh,
            json={
                "code": "RBAC-1",
                "name": "Unauthorized Prop",
                "location": "Kondapur",
                "bedrooms": 2,
                "configuration": "2 BHK",
                "price_min_inr": 5_000_000,
                "price_max_inr": 6_000_000,
            },
        ).status_code
        == 403
    )
    assert client.get("/api/v1/analytics/audit", headers=eh).status_code == 403
    assert client.delete(f"/api/v1/memory/leads/{lead_id}/bank", headers=eh).status_code == 403
    assert (
        client.patch(
            "/api/v1/settings/policy",
            headers=eh,
            json={"followup_max_per_week": 10},
        ).status_code
        == 403
    )


def test_cross_tenant_foreign_key_injection_blocked(client: TestClient) -> None:
    org_a = register_and_login(client, org_name="Org A", email="fk-a@example.com")
    org_b = register_and_login(client, org_name="Org B", email="fk-b@example.com")

    lead_a = client.post(
        "/api/v1/leads", headers=org_a["headers"], json={"full_name": "Lead A"}
    ).json()
    conv_b = client.post(
        "/api/v1/conversations",
        headers=org_b["headers"],
        json={
            "lead_id": client.post(
                "/api/v1/leads", headers=org_b["headers"], json={"full_name": "Lead B"}
            ).json()["id"]
        },
    ).json()
    exec_b_id = client.get("/api/v1/leads/executives", headers=org_b["headers"]).json()[0]["id"]
    prop_b = client.post(
        "/api/v1/properties",
        headers=org_b["headers"],
        json={
            "code": "B-PROP",
            "name": "Org B Tower",
            "location": "Kondapur",
            "bedrooms": 2,
            "configuration": "2 BHK",
            "price_min_inr": 6_000_000,
            "price_max_inr": 7_000_000,
        },
    ).json()

    # Org A must NOT link follow-ups, appointments, or handoffs to Org B records
    past = (datetime.now(UTC) - timedelta(hours=1)).isoformat()
    assert (
        client.post(
            "/api/v1/followups",
            headers=org_a["headers"],
            json={
                "lead_id": lead_a["id"],
                "conversation_id": conv_b["id"],
                "title": "Cross-tenant conv",
                "reason": "Attack",
                "scheduled_for": past,
            },
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/v1/followups",
            headers=org_a["headers"],
            json={
                "lead_id": lead_a["id"],
                "assigned_exec_id": exec_b_id,
                "title": "Cross-tenant exec",
                "reason": "Attack",
                "scheduled_for": past,
            },
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/v1/followups/appointments",
            headers=org_a["headers"],
            json={
                "lead_id": lead_a["id"],
                "property_id": prop_b["id"],
                "title": "Cross-tenant prop appt",
                "scheduled_for": past,
            },
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/v1/handoffs",
            headers=org_a["headers"],
            json={
                "lead_id": lead_a["id"],
                "conversation_id": conv_b["id"],
                "trigger_reason": "Cross-tenant handoff",
            },
        ).status_code
        == 404
    )


def test_reschedule_blocked_for_opted_out_lead_and_frequency_cap(
    client: TestClient, db_session: Session
) -> None:
    auth = register_and_login(client, email="policy@example.com")
    h = auth["headers"]
    lead = client.post(
        "/api/v1/leads",
        headers=h,
        json={"full_name": "Policy Lead", "phone": "+91-90000-11111"},
    ).json()
    past = (datetime.now(UTC) - timedelta(hours=1)).isoformat()

    task = client.post(
        "/api/v1/followups",
        headers=h,
        json={
            "lead_id": lead["id"],
            "title": "Follow-up 1",
            "reason": "Check in",
            "scheduled_for": past,
            "requires_approval": True,
        },
    ).json()
    # Opt out lead & try to reschedule cancelled/pending task -> 409 Conflict
    client.patch(f"/api/v1/leads/{lead['id']}", headers=h, json={"opted_out": True})
    resched = client.post(
        f"/api/v1/followups/{task['id']}/action",
        headers=h,
        json={
            "action": "reschedule",
            "scheduled_for": (datetime.now(UTC) + timedelta(days=1)).isoformat(),
        },
    )
    assert resched.status_code == 409

    # Test contact frequency window blocks rapid follow-up
    lead2 = client.post(
        "/api/v1/leads",
        headers=h,
        json={"full_name": "Freq Lead", "phone": "+91-90000-22222"},
    ).json()
    ld2_obj = db_session.get(Lead, uuid.UUID(lead2["id"]))
    assert ld2_obj is not None
    ld2_obj.last_contacted_at = datetime.now(UTC)
    db_session.commit()
    from app.models import Organization

    org_obj = db_session.get(Organization, ld2_obj.organization_id)
    assert org_obj is not None
    allowed, reason = check_contact_policy(db_session, ld2_obj, org_obj)
    assert allowed is False
    assert reason and "frequency limit" in reason.lower()


def test_whatsapp_webhook_deduplicates_without_inflating_processed_count(
    client: TestClient, db_session: Session
) -> None:
    org = register_and_login(client, email="wa@example.com")["org"]
    from app.models import OrganizationWhatsAppConfig

    db_session.add(
        OrganizationWhatsAppConfig(
            organization_id=uuid.UUID(org["id"]),
            phone_number_id="100200300400",
            display_label="Primary Test Number",
            is_active=True,
        )
    )
    db_session.commit()

    secret = "wh_test_secret_123"
    body = json.dumps(
        {
            "entry": [
                {
                    "changes": [
                        {
                            "value": {
                                "metadata": {"phone_number_id": "100200300400"},
                                "contacts": [
                                    {"wa_id": "919848000999", "profile": {"name": "WA Buyer"}}
                                ],
                                "messages": [
                                    {
                                        "id": "wamid.DUPTEST001",
                                        "from": "919848000999",
                                        "text": {"body": "Looking for 2 BHK in Kondapur"},
                                    }
                                ],
                            }
                        }
                    ]
                }
            ]
        }
    ).encode("utf-8")
    sig = "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()

    cfg = Settings(
        app_env="test",
        whatsapp_enabled=True,
        whatsapp_app_secret=secret,
        hindsight_enabled=False,
        allow_deterministic_fallback=True,
    )
    from app.core.config import get_settings

    client.app.dependency_overrides[get_settings] = lambda: cfg
    try:
        # Bad signature rejected
        bad = client.post(
            "/api/v1/webhooks/whatsapp",
            content=body,
            headers={"X-Hub-Signature-256": "sha256=invalid", "Content-Type": "application/json"},
        )
        assert bad.status_code == 401

        r1 = client.post(
            "/api/v1/webhooks/whatsapp",
            content=body,
            headers={"X-Hub-Signature-256": sig, "Content-Type": "application/json"},
        )
        assert r1.status_code == 200 and r1.json()["processed"] == 1

        # Exact duplicate delivery MUST report processed=0 and not duplicate audit events
        r2 = client.post(
            "/api/v1/webhooks/whatsapp",
            content=body,
            headers={"X-Hub-Signature-256": sig, "Content-Type": "application/json"},
        )
        assert r2.status_code == 200 and r2.json()["processed"] == 0
        wa_audits = db_session.scalars(
            select(AuditEvent).where(AuditEvent.action == "webhook.whatsapp_received")
        ).all()
        assert len(wa_audits) == 1
    finally:
        client.app.dependency_overrides.pop(get_settings, None)


def test_analytics_archived_only_source_reports_zero(client: TestClient) -> None:
    auth = register_and_login(client, email="arch-analytics@example.com")
    h = auth["headers"]
    lead = client.post(
        "/api/v1/leads",
        headers=h,
        json={"full_name": "Archived Buyer", "source_slug": "website_form"},
    ).json()
    client.delete(f"/api/v1/leads/{lead['id']}", headers=h)

    an = client.get("/api/v1/analytics/dashboard?days=30", headers=h).json()
    src_map = {s["source"]: s["count"] for s in an["sources"]}
    assert "Website Form" in src_map
    assert src_map["Website Form"] == 0


def test_fallback_preserves_location_change_acknowledgment_and_dedups_appointment(
    client: TestClient, db_session: Session
) -> None:
    auth = register_and_login(client, email="arjun-audit@example.com")
    h = auth["headers"]
    client.post(
        "/api/v1/properties",
        headers=h,
        json={
            "code": "KOK-1",
            "name": "UrbanNest Lakeview Kokapet",
            "location": "Kokapet",
            "bedrooms": 3,
            "configuration": "3 BHK Apartment",
            "price_min_inr": 7_900_000,
            "price_max_inr": 8_800_000,
            "possession_date": "Ready to move",
        },
    )
    lead = client.post(
        "/api/v1/leads",
        headers=h,
        json={
            "full_name": "Arjun Rao",
            "bedrooms": 3,
            "preferred_location": "Gachibowli",
            "budget_max_inr": 8_500_000,
        },
    ).json()
    conv = client.post("/api/v1/conversations", headers=h, json={"lead_id": lead["id"]}).json()

    msg = "Actually switch location to Kokapet. Can you show available properties and schedule a site visit on Sunday?"
    res1 = client.post(
        f"/api/v1/conversations/{conv['id']}/messages",
        headers=h,
        json={"content": msg},
    ).json()
    # Regression check: regenerated reply MUST still acknowledge Gachibowli -> Kokapet!
    assert "Gachibowli" in res1["reply_message"]["content"]
    assert "Kokapet" in res1["reply_message"]["content"]
    assert "UrbanNest Lakeview Kokapet" in res1["reply_message"]["content"]

    # Duplicate intent message within 10 min does not spam duplicate requested appointments
    client.post(
        f"/api/v1/conversations/{conv['id']}/messages",
        headers=h,
        json={"content": msg},
    )
    appts = db_session.scalars(
        select(Appointment).where(Appointment.lead_id == uuid.UUID(lead["id"]))
    ).all()
    assert len(appts) == 1


def test_inverted_llm_budget_rejected_and_secret_redacted() -> None:
    with pytest.raises(ValueError, match="budget_min_inr"):
        ExtractedRequirements(budget_min_inr=12_000_000, budget_max_inr=8_000_000)

    fake_key = "gsk_" + "TEST" * 6
    leaked = f"Upstream rejected key {fake_key} and Bearer tok_xyz123"
    cleaned = _redact_secret(leaked, fake_key)
    assert "gsk_" not in cleaned
    assert "tok_xyz123" not in cleaned
    assert "[REDACTED]" in cleaned


@pytest.mark.asyncio
async def test_llm_ungrounded_property_claim_flagged_honestly(
    client: TestClient, db_session: Session
) -> None:
    auth = register_and_login(client, email="ground@example.com")
    h = auth["headers"]
    lead_dto = client.post("/api/v1/leads", headers=h, json={"full_name": "Karthik"}).json()
    conv_dto = client.post(
        "/api/v1/conversations", headers=h, json={"lead_id": lead_dto["id"]}
    ).json()
    lead = db_session.get(Lead, uuid.UUID(lead_dto["id"]))
    from app.models import Conversation

    conv = db_session.get(Conversation, uuid.UUID(conv_dto["id"]))
    assert lead and conv

    class HallucinatingLLM:
        provider_name = "groq"
        model_name = "llama-3.3-70b-versatile"

        def is_configured(self) -> bool:
            return True

        async def complete_json(self, **_kwargs: Any) -> LLMResponse:
            return LLMResponse(
                ok=True,
                provider="groq",
                model=self.model_name,
                parsed_json={
                    "reply": "You should check UrbanNest Phantom Towers in Jubilee Hills!",
                    "extracted": {"bedrooms": 3},
                    "confidence": 0.9,
                },
            )

    orch = AgentOrchestrator(
        memory_service=MemoryService(settings=Settings(app_env="test", hindsight_enabled=False)),
        llm_provider=HallucinatingLLM(),
        settings=Settings(
            app_env="test", hindsight_enabled=False, allow_deterministic_fallback=False
        ),
    )
    res = await orch.process_inbound_message(
        db_session,
        conversation=conv,
        lead=lead,
        raw_content="Show me 3 BHK luxury projects",
    )
    assert any("unverified property" in w.lower() for w in res["warnings"])
    assert "must be confirmed by a human advisor" in res["reply_message"].content


@pytest.mark.asyncio
async def test_worker_retries_and_hindsight_sdk_contract_match(
    client: TestClient, db_session: Session
) -> None:
    # Verify adapter calls match actual installed hindsight-client signatures
    assert "bank_id" in inspect.signature(Hindsight.aretain).parameters
    assert "retain_async" in inspect.signature(Hindsight.aretain).parameters
    assert "prefer_observations" in inspect.signature(Hindsight.arecall).parameters
    assert "include_facts" in inspect.signature(Hindsight.areflect).parameters
    assert "state" in inspect.signature(Hindsight.alist_memories).parameters
    assert "bank_id" in inspect.signature(Hindsight.adelete_bank).parameters

    # Verify OpenAICompatibleProvider handles unconfigured cleanly
    prov = OpenAICompatibleProvider(Settings(app_env="test", llm_provider="groq", llm_api_key=""))
    resp = await prov.complete_json(system_prompt="s", user_prompt="u")
    assert resp.ok is False

    # Verify OpenAICompatibleProvider handles malformed JSON without crashing
    bad_resp = AsyncMock()
    bad_resp.status_code = 200
    bad_resp.json = lambda: {"choices": [{"message": {"content": "not valid json {{"}}]}
    with patch("app.services.llm.openai_compat.httpx.AsyncClient") as mock_http:
        mock_http.return_value.__aenter__.return_value.post = AsyncMock(return_value=bad_resp)
        cfg_llm = Settings(
            app_env="test",
            llm_provider="groq",
            llm_api_key="dummy-key-for-mock-test",
            llm_max_retries=0,
        )
        m_resp = await OpenAICompatibleProvider(cfg_llm).complete_json(
            system_prompt="s", user_prompt="u"
        )
        assert m_resp.ok is False
        assert "Invalid structured JSON" in (m_resp.error_message or "")

    # Verify HindsightMemoryProvider reports real connection failure (not fake success)
    hs = HindsightMemoryProvider(
        Settings(
            app_env="test",
            hindsight_enabled=True,
            hindsight_api_url="http://127.0.0.1:59999",
            hindsight_timeout_seconds=1.0,
        )
    )
    health = await hs.health()
    assert health.reachable is False
    assert health.status == "unreachable"

    # Verify real worker retry & backoff exhaustion on provider failure
    from app.models import FollowupTask
    from app.services.messaging.base import OutboundSendResult

    auth = register_and_login(client, email="retry@example.com")
    lead = client.post(
        "/api/v1/leads", headers=auth["headers"], json={"full_name": "Retry Buyer"}
    ).json()
    past = (datetime.now(UTC) - timedelta(hours=1)).isoformat()
    task_dto = client.post(
        "/api/v1/followups",
        headers=auth["headers"],
        json={
            "lead_id": lead["id"],
            "title": "Retry test",
            "reason": "Verify backoff",
            "scheduled_for": past,
            "requires_approval": False,
        },
    ).json()
    task_obj = db_session.get(FollowupTask, uuid.UUID(task_dto["id"]))
    assert task_obj is not None
    task_obj.max_retries = 2
    db_session.commit()

    with patch("app.services.followup_service.SimulatedMessagingProvider") as mock_sim:
        mock_sim.return_value.send_message = AsyncMock(
            return_value=OutboundSendResult(
                ok=False,
                channel="simulated",
                delivery_status="failed",
                error_message="Simulated transient outage",
            )
        )
        s1 = await process_due_followups(db_session, organization_id=task_obj.organization_id)
        db_session.commit()
        assert s1["retried"] == 1
        assert task_obj.retry_count == 1
        assert task_obj.next_retry_at is not None

        # Advance past backoff window and hit max_retries=2 -> status becomes failed
        s2 = await process_due_followups(
            db_session,
            organization_id=task_obj.organization_id,
            now=datetime.now(UTC) + timedelta(minutes=15),
        )
        db_session.commit()
        assert s2["failed"] == 1
        assert task_obj.status == "failed"
        assert task_obj.retry_count == 2


@pytest.mark.asyncio
async def test_llm_retry_after_and_schema_null_coercion() -> None:
    import httpx

    from app.agents.tools import FollowupSuggestion, HandoffSuggestion

    # Coercion handles unused null/out-of-range fields returned by live Groq models
    fs = FollowupSuggestion.model_validate(
        {
            "should_create": False,
            "task_type": None,
            "title": None,
            "reason": None,
            "delay_hours": 0,
            "priority": None,
        }
    )
    assert fs.task_type == "follow_up_message"
    assert fs.title == ""
    assert fs.delay_hours == 24
    assert fs.priority == "medium"

    fs_high = FollowupSuggestion.model_validate({"delay_hours": 999})
    assert fs_high.delay_hours == 336

    hs = HandoffSuggestion.model_validate(
        {
            "should_escalate": False,
            "trigger_type": None,
            "trigger_reason": None,
            "priority": None,
        }
    )
    assert hs.trigger_type == "site_visit_request"
    assert hs.priority == "high"

    # 429 retry honors Retry-After header and Groq body "try again in Xs"
    req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
    r_header = httpx.Response(429, headers={"retry-after": "3.5"}, text="rate limited", request=req)
    r_body = httpx.Response(
        429,
        text='{"error":{"message":"Rate limit reached. Please try again in 4.2s."}}',
        request=req,
    )
    r_ok = httpx.Response(
        200,
        json={"model": "qwen/qwen3.8-27b", "choices": [{"message": {"content": '{"ok": true}'}}]},
        request=req,
    )
    sleeps: list[float] = []

    async def fake_sleep(delay: float) -> None:
        sleeps.append(delay)

    with (
        patch("app.services.llm.openai_compat.httpx.AsyncClient") as mock_http,
        patch("app.services.llm.openai_compat.asyncio.sleep", side_effect=fake_sleep),
    ):
        mock_http.return_value.__aenter__.return_value.post = AsyncMock(
            side_effect=[r_header, r_body, r_ok]
        )
        cfg = Settings(
            app_env="test",
            llm_provider="groq",
            llm_api_key="dummy-key-for-mock-test",
            llm_max_retries=2,
        )
        res = await OpenAICompatibleProvider(cfg).complete_json(system_prompt="s", user_prompt="u")

    assert res.ok is True
    assert res.parsed_json == {"ok": True}
    assert len(sleeps) == 2
    assert sleeps[0] == pytest.approx(3.5, abs=0.01)
    assert sleeps[1] == pytest.approx(4.55, abs=0.01)


@pytest.mark.asyncio
async def test_hindsight_bank_not_found_returns_empty_not_outage() -> None:
    class FakeNotFound(Exception):
        status = 404
        body = '{"detail":"Bank \'org_a__lead_1\' not found"}'

    class FakeWrongEndpoint404(Exception):
        status = 404
        body = '{"detail":"Not Found"}'

    hs = HindsightMemoryProvider(
        Settings(app_env="test", hindsight_enabled=True, hindsight_api_url="http://127.0.0.1:8888")
    )
    fake_client = AsyncMock()
    fake_client.arecall = AsyncMock(side_effect=FakeNotFound("Bank not found"))
    fake_client.areflect = AsyncMock(side_effect=FakeNotFound("Bank not found"))
    fake_client.alist_memories = AsyncMock(side_effect=FakeNotFound("Bank not found"))
    fake_client.aclose = AsyncMock()

    bank_id = "org_" + "a" * 32 + "__lead_" + "1" * 32
    with patch.object(hs, "_build_client", return_value=fake_client):
        rec = await hs.recall(bank_id, "budget")
        ref = await hs.reflect(bank_id, "summary")
        lst = await hs.list_memories(bank_id)

    assert rec.ok is True and rec.items == [] and rec.raw == {"bank_exists": False}
    assert ref.ok is True and ref.reflection_text == "" and ref.raw == {"bank_exists": False}
    assert lst.ok is True and lst.items == [] and lst.raw == {"bank_exists": False}

    # Generic endpoint 404 MUST still fail honestly as an error
    fake_client.arecall = AsyncMock(side_effect=FakeWrongEndpoint404("Not Found"))
    with patch.object(hs, "_build_client", return_value=fake_client):
        bad = await hs.recall(bank_id, "budget")
    assert bad.ok is False and bad.status == "failed"
