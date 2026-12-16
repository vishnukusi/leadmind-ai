from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import uuid
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.agents.orchestrator import AgentOrchestrator
from app.core.config import Settings, get_settings
from app.core.security import AUTH_COOKIE_NAME, CSRF_COOKIE_NAME
from app.models import (
    Conversation,
    FollowupTask,
    Lead,
    Message,
    Organization,
    OrganizationWhatsAppConfig,
    OutboundMessage,
    Property,
)
from app.services.followup_service import apply_followup_action, process_due_followups
from app.services.messaging.base import OutboundSendResult
from app.services.outbound_service import process_outbound_queue
from tests.conftest import register_and_login


def _wa_payload(
    *,
    phone_number_id: str | None,
    wamid: str,
    sender_phone: str,
    text: str,
    spoofed_org_id: str | None = None,
) -> bytes:
    value: dict[str, object] = {
        "contacts": [{"wa_id": sender_phone, "profile": {"name": f"Prospect {sender_phone[-4:]}"}}],
        "messages": [{"id": wamid, "from": sender_phone, "text": {"body": text}}],
    }
    if phone_number_id is not None:
        value["metadata"] = {"phone_number_id": phone_number_id}
    if spoofed_org_id is not None:
        value["organization_id"] = spoofed_org_id
    return json.dumps({"entry": [{"changes": [{"value": value}]}]}).encode("utf-8")


def _sign(body: bytes, secret: str) -> str:
    return "sha256=" + hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()


# ── L-01: WhatsApp webhook multi-tenant isolation ────────────────────────────


def test_l01_whatsapp_webhook_routes_by_phone_number_id_and_rejects_unknown(
    client: TestClient, db_session: Session
) -> None:
    org_a = register_and_login(client, org_name="Alpha Realty", email="alpha@example.com")["org"]
    org_b = register_and_login(client, org_name="Beta Realty", email="beta@example.com")["org"]
    org_a_id = uuid.UUID(org_a["id"])
    org_b_id = uuid.UUID(org_b["id"])

    db_session.add_all(
        [
            OrganizationWhatsAppConfig(
                organization_id=org_a_id, phone_number_id="1111111111", is_active=True
            ),
            OrganizationWhatsAppConfig(
                organization_id=org_b_id, phone_number_id="2222222222", is_active=True
            ),
        ]
    )
    db_session.commit()

    secret = "wh_l01_secret"
    cfg = Settings(
        app_env="test",
        whatsapp_enabled=True,
        whatsapp_app_secret=secret,
        hindsight_enabled=False,
        allow_deterministic_fallback=True,
    )
    client.app.dependency_overrides[get_settings] = lambda: cfg
    try:
        # 1. Invalid signature rejected
        bad_body = _wa_payload(
            phone_number_id="2222222222",
            wamid="wamid.BADSIG",
            sender_phone="919848000200",
            text="Hi",
        )
        assert (
            client.post(
                "/api/v1/webhooks/whatsapp",
                content=bad_body,
                headers={"X-Hub-Signature-256": "sha256=wrong", "Content-Type": "application/json"},
            ).status_code
            == 401
        )

        # 2. Message for Org B with spoofed Org A id MUST still route ONLY to Org B
        body_b = _wa_payload(
            phone_number_id="2222222222",
            wamid="wamid.ORGB001",
            sender_phone="919848000201",
            text="Interested in 3 BHK Kokapet",
            spoofed_org_id=org_a["id"],
        )
        r_b = client.post(
            "/api/v1/webhooks/whatsapp",
            content=body_b,
            headers={
                "X-Hub-Signature-256": _sign(body_b, secret),
                "Content-Type": "application/json",
            },
        )
        assert r_b.status_code == 200 and r_b.json()["processed"] == 1
        assert db_session.scalars(select(Lead).where(Lead.organization_id == org_a_id)).all() == []
        leads_b = db_session.scalars(select(Lead).where(Lead.organization_id == org_b_id)).all()
        assert len(leads_b) == 1

        # 3. Unknown phone_number_id rejected with 404 (no lead/conversation created anywhere)
        body_unk = _wa_payload(
            phone_number_id="9999999999",
            wamid="wamid.UNK001",
            sender_phone="919848000999",
            text="Should be rejected",
        )
        r_unk = client.post(
            "/api/v1/webhooks/whatsapp",
            content=body_unk,
            headers={
                "X-Hub-Signature-256": _sign(body_unk, secret),
                "Content-Type": "application/json",
            },
        )
        assert r_unk.status_code == 404
        assert r_unk.json()["received"] is False
        assert len(db_session.scalars(select(Lead)).all()) == 1

        # 4. Missing metadata.phone_number_id rejected
        body_missing = _wa_payload(
            phone_number_id=None,
            wamid="wamid.MISS001",
            sender_phone="919848000888",
            text="No metadata",
        )
        r_miss = client.post(
            "/api/v1/webhooks/whatsapp",
            content=body_missing,
            headers={
                "X-Hub-Signature-256": _sign(body_missing, secret),
                "Content-Type": "application/json",
            },
        )
        assert r_miss.status_code == 404
        assert len(db_session.scalars(select(Lead)).all()) == 1

        # 5. Duplicate inbound webhook remains idempotent
        r_dup = client.post(
            "/api/v1/webhooks/whatsapp",
            content=body_b,
            headers={
                "X-Hub-Signature-256": _sign(body_b, secret),
                "Content-Type": "application/json",
            },
        )
        assert r_dup.status_code == 200
        assert r_dup.json()["processed"] == 0
        assert r_dup.json()["deduplicated"] == 1
    finally:
        client.app.dependency_overrides.pop(get_settings, None)


# ── L-02: Transactional outbox for immediate AI WhatsApp replies ─────────────


@pytest.mark.asyncio
async def test_l02_outbound_outbox_delivery_retry_permanent_failure_and_opt_out(
    client: TestClient, db_session: Session
) -> None:
    auth = register_and_login(client, email="outbox@example.com")
    org_id = uuid.UUID(auth["org"]["id"])
    db_session.add(
        OrganizationWhatsAppConfig(
            organization_id=org_id, phone_number_id="555666777888", is_active=True
        )
    )
    db_session.commit()

    lead_dto = client.post(
        "/api/v1/leads",
        headers=auth["headers"],
        json={"full_name": "WA Outbox Lead", "phone": "+919848001234"},
    ).json()
    conv_dto = client.post(
        "/api/v1/conversations",
        headers=auth["headers"],
        json={"lead_id": lead_dto["id"], "channel": "whatsapp"},
    ).json()
    lead = db_session.get(Lead, uuid.UUID(lead_dto["id"]))
    conv = db_session.get(Conversation, uuid.UUID(conv_dto["id"]))
    assert lead and conv

    cfg = Settings(
        app_env="test",
        hindsight_enabled=False,
        allow_deterministic_fallback=True,
        outbound_max_attempts=3,
    )
    orch = AgentOrchestrator(settings=cfg)
    turn = await orch.process_inbound_message(
        db_session,
        conversation=conv,
        lead=lead,
        raw_content="Looking for 2 BHK in Kondapur",
    )
    db_session.commit()
    reply_msg = turn["reply_message"]
    assert reply_msg is not None
    assert reply_msg.delivery_status == "queued"

    outbox = db_session.scalar(
        select(OutboundMessage).where(OutboundMessage.message_id == reply_msg.id)
    )
    assert outbox is not None and outbox.status == "queued"

    # 1. Transient failure -> retried with backoff
    with patch("app.services.outbound_service.WhatsAppCloudProvider") as mock_wa:
        mock_wa.return_value.send_message = AsyncMock(
            return_value=OutboundSendResult(
                ok=False,
                channel="whatsapp",
                delivery_status="failed",
                error_message="WhatsApp API HTTP 503",
                retryable=True,
            )
        )
        s1 = await process_outbound_queue(db_session, organization_id=org_id, settings=cfg)
    assert s1["retried"] == 1
    db_session.refresh(outbox)
    assert outbox.status == "queued" and outbox.attempt_count == 1 and outbox.next_attempt_at

    # 2. Retry succeeds -> marks sent + persists provider_message_id; re-running does not send twice
    send_mock = AsyncMock(
        return_value=OutboundSendResult(
            ok=True,
            channel="whatsapp",
            delivery_status="sent",
            external_message_id="wamid.SENT_OK_1",
        )
    )
    with patch("app.services.outbound_service.WhatsAppCloudProvider") as mock_wa:
        mock_wa.return_value.send_message = send_mock
        s2 = await process_outbound_queue(
            db_session,
            organization_id=org_id,
            settings=cfg,
            now=datetime.now(UTC) + timedelta(minutes=5),
        )
        s3 = await process_outbound_queue(
            db_session,
            organization_id=org_id,
            settings=cfg,
            now=datetime.now(UTC) + timedelta(minutes=10),
        )
    assert s2["sent"] == 1 and s3["checked"] == 0 and send_mock.await_count == 1
    db_session.refresh(outbox)
    db_session.refresh(reply_msg)
    assert outbox.status == "sent" and outbox.provider_message_id == "wamid.SENT_OK_1"
    assert (
        reply_msg.delivery_status == "sent" and reply_msg.external_message_id == "wamid.SENT_OK_1"
    )

    # 3. Permanent failure marks failed immediately (never falsely sent)
    t_perm = await orch.process_inbound_message(
        db_session, conversation=conv, lead=lead, raw_content="Any updates?"
    )
    db_session.commit()
    with patch("app.services.outbound_service.WhatsAppCloudProvider") as mock_wa:
        mock_wa.return_value.send_message = AsyncMock(
            return_value=OutboundSendResult(
                ok=False,
                channel="whatsapp",
                delivery_status="failed",
                error_message="WhatsApp API HTTP 400: Invalid recipient",
                retryable=False,
            )
        )
        sp = await process_outbound_queue(db_session, organization_id=org_id, settings=cfg)
    assert sp["failed"] == 1
    perm_msg = db_session.get(Message, t_perm["reply_message"].id)
    assert perm_msg is not None and perm_msg.delivery_status == "failed"

    # 4. Opt-out ack MUST still deliver even after lead.opted_out becomes True
    opt_turn = await orch.process_inbound_message(
        db_session, conversation=conv, lead=lead, raw_content="STOP"
    )
    db_session.commit()
    opt_box = db_session.scalar(
        select(OutboundMessage).where(OutboundMessage.message_id == opt_turn["reply_message"].id)
    )
    assert opt_box is not None and opt_box.is_opt_out_ack is True
    with patch("app.services.outbound_service.WhatsAppCloudProvider") as mock_wa:
        mock_wa.return_value.send_message = AsyncMock(
            return_value=OutboundSendResult(
                ok=True,
                channel="whatsapp",
                delivery_status="sent",
                external_message_id="wamid.OPTOUT_ACK",
            )
        )
        so = await process_outbound_queue(db_session, organization_id=org_id, settings=cfg)
    assert so["sent"] == 1

    # 5. Simulated channel continues working cleanly without outbox rows
    sim_conv_dto = client.post(
        "/api/v1/conversations",
        headers=auth["headers"],
        json={"lead_id": lead_dto["id"], "channel": "simulated"},
    ).json()
    sim_conv = db_session.get(Conversation, uuid.UUID(sim_conv_dto["id"]))
    assert sim_conv
    lead.opted_out = False
    db_session.commit()
    sim_turn = await orch.process_inbound_message(
        db_session, conversation=sim_conv, lead=lead, raw_content="Checking simulated inbox"
    )
    assert sim_turn["reply_message"].delivery_status == "simulated"


# ── L-03: Concurrent follow-up task claiming (real PostgreSQL SKIP LOCKED) ──


@pytest.mark.asyncio
async def test_l03_concurrent_followup_workers_and_stale_claim_recovery(
    client: TestClient, db_session: Session, test_engine
) -> None:
    auth = register_and_login(client, email="conc-fu@example.com")
    org_id = uuid.UUID(auth["org"]["id"])
    lead = client.post(
        "/api/v1/leads", headers=auth["headers"], json={"full_name": "Concurrent Buyer"}
    ).json()
    past = (datetime.now(UTC) - timedelta(hours=1)).isoformat()
    task_dto = client.post(
        "/api/v1/followups",
        headers=auth["headers"],
        json={
            "lead_id": lead["id"],
            "title": "Single send check",
            "reason": "Verify SKIP LOCKED",
            "scheduled_for": past,
            "requires_approval": False,
        },
    ).json()
    task_id = uuid.UUID(task_dto["id"])
    db_session.commit()

    # Use two independent PostgreSQL sessions running concurrently
    factory = sessionmaker(
        bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False
    )

    async def _run_worker(name: str) -> dict:
        with factory() as sess:
            return await process_due_followups(sess, organization_id=org_id, worker_id=name)

    with patch("app.services.followup_service.SimulatedMessagingProvider") as mock_sim:

        async def _slow_send(*_args, **_kwargs):
            await asyncio.sleep(0.15)
            return OutboundSendResult(
                ok=True,
                channel="simulated",
                delivery_status="simulated",
                external_message_id="sim-once-1",
                simulated=True,
            )

        mock_sim.return_value.send_message = AsyncMock(side_effect=_slow_send)
        res_a, res_b = await asyncio.gather(_run_worker("w1"), _run_worker("w2"))

    assert res_a["completed"] + res_b["completed"] == 1
    assert res_a["checked"] + res_b["checked"] == 1

    # Stale claim recovery + block mutation while processing
    with factory() as sess:
        t = sess.get(FollowupTask, task_id)
        assert t is not None
        t.status = "processing"
        t.claimed_at = datetime.now(UTC) - timedelta(minutes=15)
        t.claimed_by = "crashed-worker"
        t.claim_token = "stale-tok"
        t.decision_context_json = {}
        sess.commit()

        from app.core.exceptions import ConflictError

        with pytest.raises(ConflictError):
            apply_followup_action(
                sess,
                organization_id=org_id,
                task_id=task_id,
                action="complete",
                actor_user_id=uuid.UUID(auth["user"]["id"]),
            )
        # Re-run recovers stale claim (advance clock past 24h contact policy window) and completes task
        rec = await process_due_followups(
            sess,
            organization_id=org_id,
            now=datetime.now(UTC) + timedelta(hours=30),
            stale_claim_seconds=60,
        )
        assert rec["recovered"] == 1
        assert rec["completed"] == 1


# ── L-04: Production configuration fails closed ──────────────────────────────


def test_l04_production_config_fails_closed() -> None:
    # Missing SECRET_KEY fails in production/staging
    with pytest.raises(ValueError, match="SECRET_KEY"):
        Settings(app_env="production", secret_key="", cookie_secure=True, debug=False)
    with pytest.raises(ValueError, match="SECRET_KEY"):
        Settings(app_env="staging", secret_key="", cookie_secure=True, debug=False)
    # Placeholder / weak / repeated secret fails
    with pytest.raises(ValueError, match="SECRET_KEY"):
        Settings(
            app_env="production",
            secret_key="change-me-to-a-long-random-string-at-least-32-chars",
            cookie_secure=True,
            debug=False,
        )
    with pytest.raises(ValueError, match="SECRET_KEY"):
        Settings(app_env="production", secret_key="a" * 48, cookie_secure=True, debug=False)
    # Insecure cookie fails in production
    good_secret = "V8k!mP2xQ9rL4wZ7nT5bY3cF6hJ1dG0sA"
    with pytest.raises(ValueError, match="COOKIE_SECURE"):
        Settings(app_env="production", secret_key=good_secret, cookie_secure=False, debug=False)
    # Wildcard CORS fails in production
    with pytest.raises(ValueError, match="CORS_ORIGINS"):
        Settings(
            app_env="production",
            secret_key=good_secret,
            cookie_secure=True,
            cors_origins="*",
            debug=False,
        )
    # Valid strong secret + secure cookie succeeds
    prod = Settings(
        app_env="production",
        secret_key=good_secret,
        cookie_secure=True,
        cors_origins="https://app.leadmind.example.com",
        debug=False,
    )
    assert prod.cookie_secure is True
    # Development remains usable without explicit SECRET_KEY
    dev = Settings(app_env="development", secret_key="")
    assert len(dev.secret_key) >= 32


# ── L-05 & L-06: Cookie auth + workspace-aware login + registration gate ─────


def test_l05_l06_workspace_aware_login_same_email_and_cookie_logout(client: TestClient) -> None:
    email = "shared-agent@example.com"
    a = register_and_login(client, org_name="Workspace One", email=email, password="PasswordOne!1")
    b = register_and_login(client, org_name="Workspace Two", email=email, password="PasswordTwo!2")
    assert a["org"]["slug"] != b["org"]["slug"]

    # Login resolves strictly inside target workspace
    login_a = client.post(
        "/api/v1/auth/login",
        json={"organization_slug": a["org"]["slug"], "email": email, "password": "PasswordOne!1"},
    )
    assert login_a.status_code == 200
    assert login_a.json()["organization"]["id"] == a["org"]["id"]
    assert AUTH_COOKIE_NAME in login_a.cookies
    assert CSRF_COOKIE_NAME in login_a.cookies

    # Using Workspace One password against Workspace Two MUST fail generically
    cross = client.post(
        "/api/v1/auth/login",
        json={"organization_slug": b["org"]["slug"], "email": email, "password": "PasswordOne!1"},
    )
    assert cross.status_code == 401
    assert "Invalid workspace, email, or password." in cross.text

    # Invalid workspace returns identical generic error
    bad_org = client.post(
        "/api/v1/auth/login",
        json={"organization_slug": "no-such-org", "email": email, "password": "PasswordOne!1"},
    )
    assert bad_org.status_code == 401
    assert "Invalid workspace, email, or password." in bad_org.text

    # Logout clears cookies
    lo = client.post("/api/v1/auth/logout")
    assert lo.status_code == 200
    set_cookie_hdr = " ".join(lo.headers.get_list("set-cookie"))
    assert AUTH_COOKIE_NAME in set_cookie_hdr and "Max-Age=0" in set_cookie_hdr

    # ALLOW_PUBLIC_REGISTRATION=false blocks public signup
    closed_cfg = Settings(app_env="test", allow_public_registration=False)
    client.app.dependency_overrides[get_settings] = lambda: closed_cfg
    try:
        r_closed = client.post(
            "/api/v1/auth/register",
            json={
                "organization_name": "Blocked Org",
                "full_name": "Blocked",
                "email": "blocked@example.com",
                "password": "StrongPassword!1",
            },
        )
        assert r_closed.status_code == 403
    finally:
        client.app.dependency_overrides.pop(get_settings, None)


# ── L-07: User-created properties default to non-demo ────────────────────────


def test_l07_properties_default_non_demo_and_demo_flag_restricted(
    client: TestClient, db_session: Session
) -> None:
    auth = register_and_login(client, org_name="Real Homes", email="real@example.com")
    r_real = client.post(
        "/api/v1/properties",
        headers=auth["headers"],
        json={
            "code": "RH-101",
            "name": "Real Heights Jubilee",
            "location": "Jubilee Hills",
            "bedrooms": 3,
            "configuration": "3 BHK",
            "price_min_inr": 15_000_000,
            "price_max_inr": 18_000_000,
            "is_demo_data": True,  # Non-demo org MUST NOT stamp demo flag
        },
    )
    assert r_real.status_code == 201
    assert r_real.json()["is_demo_data"] is False
    assert r_real.json()["source_label"] == "Manual Entry"

    # Demo org admin CAN explicitly mark a property as demo
    org_obj = db_session.get(Organization, uuid.UUID(auth["org"]["id"]))
    assert org_obj is not None
    org_obj.is_demo = True
    db_session.commit()
    r_demo = client.post(
        "/api/v1/properties",
        headers=auth["headers"],
        json={
            "code": "RH-DEMO",
            "name": "Demo Heights",
            "location": "Kondapur",
            "bedrooms": 2,
            "configuration": "2 BHK",
            "price_min_inr": 6_000_000,
            "price_max_inr": 7_000_000,
            "is_demo_data": True,
        },
    )
    assert r_demo.status_code == 201
    assert r_demo.json()["is_demo_data"] is True
    assert db_session.get(Property, uuid.UUID(r_real.json()["id"])).is_demo_data is False


# ── Extra audit concerns: public health redaction + DB composite tenant FK ───


def test_public_health_redaction_and_db_composite_tenant_fk(
    client: TestClient, db_session: Session
) -> None:
    auth = register_and_login(client, org_name="Org Alpha", email="h-a@example.com")
    org_b = register_and_login(client, org_name="Org Beta", email="h-b@example.com")["org"]

    # Unauthenticated /api/v1/health hides internal version/environment/endpoint/detail
    client.cookies.clear()
    pub = client.get("/api/v1/health").json()
    assert pub["version"] == "redacted"
    assert pub["environment"] == "redacted"
    assert pub["hindsight"]["endpoint"] is None
    assert pub["llm"]["detail"] is None

    # Authenticated caller sees full details
    priv = client.get("/api/v1/health", headers=auth["headers"]).json()
    assert priv["version"] != "redacted"
    assert priv["environment"] == "test"

    # Composite PostgreSQL FK blocks cross-tenant Conversation -> Lead link even bypassing API
    lead_b = client.post(
        "/api/v1/leads",
        headers={
            "Authorization": f"Bearer {register_and_login(client, org_name='Org C', email='h-c@example.com')['token']}"
        },
        json={"full_name": "Foreign Lead"},
    ).json()
    _ = org_b
    bad_conv = Conversation(
        organization_id=uuid.UUID(auth["org"]["id"]),
        lead_id=uuid.UUID(lead_b["id"]),
        channel="simulated",
    )
    db_session.add(bad_conv)
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()
