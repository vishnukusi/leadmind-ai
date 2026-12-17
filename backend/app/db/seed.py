from __future__ import annotations

from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_session_factory
from app.core.security import hash_password
from app.memory.base import build_prospect_bank_id
from app.models import (
    AgentActivityLog,
    Appointment,
    ConsentRecord,
    Conversation,
    FollowupTask,
    Handoff,
    Lead,
    LeadRequirementHistory,
    LeadSource,
    Message,
    Organization,
    Property,
    SalesExecutive,
    User,
)
from app.services.handoff_service import build_handoff_briefing
from app.services.lead_service import compute_qualification_score
from app.services.property_matching_service import match_properties_for_lead


def seed_urbannest_demo(db: Session) -> dict[str, int]:
    """Idempotently seed fictional UrbanNest Realty Hyderabad demonstration data."""
    settings = get_settings()
    now = datetime.now(UTC)

    org = db.scalar(select(Organization).where(Organization.slug == "urbannest-realty-demo"))
    if org is not None:
        if settings.app_env in ("staging", "production") and not settings.demo_admin_password:
            raise RuntimeError(
                "DEMO_ADMIN_PASSWORD must be explicitly configured to seed demo accounts in staging/production."
            )
        demo_password = settings.demo_admin_password or "UrbanNestDemo!2026"
        admin = db.scalar(
            select(User).where(
                User.organization_id == org.id, User.email == settings.demo_admin_email.lower()
            )
        )
        if admin is None:
            admin = User(
                organization_id=org.id,
                email=settings.demo_admin_email.lower(),
                full_name="Aarav Mehta",
                password_hash=hash_password(demo_password),
                role="admin",
                is_active=True,
            )
            db.add(admin)
        else:
            admin.password_hash = hash_password(demo_password)
            admin.is_active = True
        db.commit()
        return {"skipped_existing": 1, "demo_admin_ready": 1}

    org = Organization(
        name="UrbanNest Realty (Demo)",
        slug="urbannest-realty-demo",
        domain="residential_real_estate",
        city="Hyderabad",
        country="India",
        description="Fictional demonstration organization for LeadMind AI hackathon showcase.",
        is_demo=True,
        settings_json={
            "followup_min_hours_between_contacts": settings.followup_min_hours_between_contacts,
            "followup_max_per_week": settings.followup_max_per_week,
            "auto_handoff_on_visit": True,
            "require_approval_for_outbound": True,
        },
    )
    db.add(org)
    db.flush()

    if settings.app_env in ("staging", "production") and not settings.demo_admin_password:
        raise RuntimeError(
            "Refusing to seed demo accounts in staging/production without explicit DEMO_ADMIN_PASSWORD."
        )
    demo_password = settings.demo_admin_password or "UrbanNestDemo!2026"
    demo_pw_hash = hash_password(demo_password)
    admin = User(
        organization_id=org.id,
        email=settings.demo_admin_email.lower(),
        full_name="Aarav Mehta",
        password_hash=demo_pw_hash,
        role="admin",
    )
    manager = User(
        organization_id=org.id,
        email="manager@urbannest-demo.example.com",
        full_name="Divya Krishnan",
        password_hash=demo_pw_hash,
        role="manager",
    )
    db.add_all([admin, manager])
    db.flush()

    exec_specs = [
        (
            "ananya@urbannest-demo.example.com",
            "Ananya Sharma",
            "+91-90000-10101",
            "Gachibowli & Financial District",
        ),
        (
            "rohan@urbannest-demo.example.com",
            "Rohan Kulkarni",
            "+91-90000-10102",
            "Kondapur & Hitech City",
        ),
        (
            "sneha@urbannest-demo.example.com",
            "Sneha Reddy",
            "+91-90000-10103",
            "Kokapet & Narsingi",
        ),
        (
            "vikram@urbannest-demo.example.com",
            "Vikram Nair",
            "+91-90000-10104",
            "Tellapur & Gachibowli",
        ),
        (
            "kavya@urbannest-demo.example.com",
            "Kavya Iyer",
            "+91-90000-10105",
            "Madhapur & Kondapur",
        ),
    ]
    executives: list[SalesExecutive] = []
    for email, name, phone, territory in exec_specs:
        u = User(
            organization_id=org.id,
            email=email,
            full_name=name,
            password_hash=demo_pw_hash,
            role="sales_exec",
        )
        db.add(u)
        db.flush()
        ex = SalesExecutive(
            organization_id=org.id,
            user_id=u.id,
            display_name=name,
            phone=phone,
            territory=territory,
            max_active_leads=35,
            is_available=True,
        )
        db.add(ex)
        executives.append(ex)
    db.flush()

    source_specs = [
        ("Website Form", "website_form", "web"),
        ("Listing Portal", "listing_portal", "portal"),
        ("Ad Campaign", "ad_campaign", "ads"),
        ("WhatsApp", "whatsapp", "whatsapp"),
        ("Manual Entry", "manual", "manual"),
        ("Customer Referral", "referral", "referral"),
    ]
    sources: dict[str, LeadSource] = {}
    for name, slug, ctype in source_specs:
        src = LeadSource(
            organization_id=org.id,
            name=name,
            slug=slug,
            channel_type=ctype,
            description=f"Fictional demo source: {name}",
        )
        db.add(src)
        sources[slug] = src
    db.flush()

    # Fictional Hyderabad Property Catalogue (clearly labeled demo data)
    prop_specs = [
        dict(
            code="UN-GAC-301",
            name="UrbanNest Skycrest Gachibowli",
            location="Gachibowli",
            micro_market="IT Corridor West",
            bedrooms=3,
            configuration="3 BHK Apartment",
            price_min_inr=8_200_000,
            price_max_inr=9_100_000,
            carpet_area_sqft=1480,
            amenities=["gym", "swimming pool", "clubhouse", "parking", "security", "power backup"],
            connectivity_info="1.8 km to Outer Ring Road (ORR) Exit 2; 10 min to Financial District & ISB Road.",
            payment_plan_summary="20% on booking, 60% construction-linked, 20% on handover (demo schedule).",
            possession_date="Ready to move",
            availability_status="available",
            description="Fictional 3 BHK high-rise residence near Gachibowli IT hubs with landscaped podium.",
        ),
        dict(
            code="UN-KOK-302",
            name="UrbanNest Lakeview Residences Kokapet",
            location="Kokapet",
            micro_market="Neopolis Corridor",
            bedrooms=3,
            configuration="3 BHK Apartment",
            price_min_inr=7_900_000,
            price_max_inr=8_800_000,
            carpet_area_sqft=1520,
            amenities=[
                "gym",
                "swimming pool",
                "clubhouse",
                "ev charging",
                "jogging track",
                "parking",
            ],
            connectivity_info="Direct ORR road access; 12 min to Financial District and Gachibowli.",
            payment_plan_summary="10:80:10 demo subvention plan available (verify eligibility with sales advisor).",
            possession_date="Ready to move",
            availability_status="available",
            description="Fictional gated 3 BHK community in Kokapet overlooking green belt and ORR corridor.",
        ),
        dict(
            code="UN-KON-201",
            name="UrbanNest MetroPark Kondapur",
            location="Kondapur",
            micro_market="Kondapur Central",
            bedrooms=2,
            configuration="2 BHK Apartment",
            price_min_inr=6_900_000,
            price_max_inr=7_600_000,
            carpet_area_sqft=1120,
            amenities=["gym", "clubhouse", "play area", "parking", "security", "power backup"],
            connectivity_info="2.4 km to HITEC City Metro station; easy access to Kondapur Main Road & Botanical Garden.",
            payment_plan_summary="15% booking, flexible quarterly slabs over 18 months (demo terms).",
            possession_date="Q2 2027",
            availability_status="available",
            description="Fictional contemporary 2 BHK apartments tailored for tech professionals preferring metro connectivity.",
        ),
        dict(
            code="UN-KON-202",
            name="UrbanNest Courtyard Kondapur",
            location="Kondapur",
            micro_market="Kothaguda Border",
            bedrooms=2,
            configuration="2 BHK Apartment",
            price_min_inr=7_200_000,
            price_max_inr=7_900_000,
            carpet_area_sqft=1185,
            amenities=["gym", "swimming pool", "co-working", "parking", "garden"],
            connectivity_info="3.1 km to Raidurg Metro; 10 min drive to Gachibowli & Hitech City.",
            payment_plan_summary="20:80 possession-linked demo payment option.",
            possession_date="Ready to move",
            availability_status="limited",
            description="Fictional boutique 2 BHK towers with co-working lounge and metro shuttle.",
        ),
        dict(
            code="UN-FIN-303",
            name="UrbanNest Sovereign Financial District",
            location="Financial District",
            micro_market="Nanakramguda",
            bedrooms=3,
            configuration="3 BHK Apartment",
            price_min_inr=10_400_000,
            price_max_inr=11_800_000,
            carpet_area_sqft=1780,
            amenities=[
                "gym",
                "swimming pool",
                "clubhouse",
                "ev charging",
                "co-working",
                "security",
            ],
            connectivity_info="Direct access to ORR Service Road & ISB Road; 25 min to RGIA airport via ORR.",
            payment_plan_summary="Standard construction-linked demo schedule (10% booking + 8 milestones).",
            possession_date="Q4 2027",
            availability_status="available",
            description="Fictional premium 3 BHK towers in Financial District with wide road connectivity.",
        ),
        dict(
            code="UN-NAR-304",
            name="UrbanNest Veranda Narsingi",
            location="Narsingi",
            micro_market="West Corridor",
            bedrooms=3,
            configuration="3 BHK Apartment",
            price_min_inr=7_400_000,
            price_max_inr=8_400_000,
            carpet_area_sqft=1410,
            amenities=["gym", "play area", "garden", "parking", "jogging track"],
            connectivity_info="1.5 km to ORR service road; 15 min to Kokapet and Financial District.",
            payment_plan_summary="15% booking, bank loan friendly demo schedule.",
            possession_date="Q3 2027",
            availability_status="available",
            description="Fictional family-oriented 3 BHK community near Narsingi junction.",
        ),
        dict(
            code="UN-MAD-203",
            name="UrbanNest Pulse Madhapur",
            location="Madhapur",
            micro_market="Hitech Corridor",
            bedrooms=2,
            configuration="2 BHK Apartment",
            price_min_inr=8_600_000,
            price_max_inr=9_500_000,
            carpet_area_sqft=1190,
            amenities=["gym", "clubhouse", "co-working", "security", "parking"],
            connectivity_info="1.1 km to Durgam Cheruvu Metro station; walkable to IT offices.",
            payment_plan_summary="25% booking, balance on handover (demo schedule).",
            possession_date="Ready to move",
            availability_status="available",
            description="Fictional metro-proximate 2 BHK residences in Madhapur.",
        ),
    ]
    properties: dict[str, Property] = {}
    for ps in prop_specs:
        ps_copy = dict(ps)
        ps_copy["amenities_json"] = ps_copy.pop("amenities")
        p = Property(
            organization_id=org.id,
            developer="UrbanNest Demo Developments",
            property_type="apartment",
            source_label="Fictional UrbanNest Demo Catalogue",
            is_demo_data=True,
            last_verified_at=now - timedelta(days=2),
            **ps_copy,
        )
        db.add(p)
        properties[ps["code"]] = p
    db.flush()

    def _make_lead(
        full_name: str,
        email: str,
        phone: str,
        source_slug: str,
        exec_idx: int,
        status: str,
        priority: str,
        bedrooms: int | None,
        location: str | None,
        budget_max: int | None,
        timeline: str | None,
        amenities: list[str],
        connectivity: str | None,
        preferred_channel: str,
        visit_interest: str | None,
        notes: str,
        days_ago: int = 3,
    ) -> Lead:
        ld = Lead(
            organization_id=org.id,
            source_id=sources[source_slug].id,
            assigned_exec_id=executives[exec_idx].id,
            full_name=full_name,
            email=email,
            phone=phone,
            status=status,
            priority=priority,
            property_type="apartment" if bedrooms else None,
            bedrooms=bedrooms,
            preferred_location=location,
            budget_min_inr=int(budget_max * 0.88) if budget_max else None,
            budget_max_inr=budget_max,
            purchase_timeline=timeline,
            amenities_json=amenities,
            connectivity_preferences=connectivity,
            preferred_channel=preferred_channel,
            site_visit_interest=visit_interest,
            notes=notes,
            memory_bank_id="pending",
            is_demo_data=True,
            last_contacted_at=now - timedelta(days=max(0, days_ago - 1)),
            created_at=now - timedelta(days=days_ago),
        )
        ld.qualification_score = compute_qualification_score(ld)
        db.add(ld)
        db.flush()
        ld.memory_bank_id = build_prospect_bank_id(org.id, ld.id)
        db.add(
            ConsentRecord(
                organization_id=org.id,
                lead_id=ld.id,
                channel=preferred_channel,
                consent_type="sales_followup",
                granted=True,
                source=source_slug,
            )
        )
        return ld

    # Featured Demo Prospects from Master Prompt
    arjun = _make_lead(
        "Arjun Rao",
        "arjun.rao@example.com",
        "+91-98480-00101",
        "website_form",
        0,
        "qualified",
        "high",
        3,
        "Gachibowli",
        8_500_000,
        "Within 30 days",
        ["gym", "parking", "swimming pool"],
        "Near IT Corridor & ORR",
        "whatsapp",
        "Interested in scheduling a site visit",
        "Fictional demo prospect: urgent 3 BHK buyer; ideal for location-change demo (Gachibowli -> Kokapet).",
        days_ago=4,
    )
    priya = _make_lead(
        "Priya Nair",
        "priya.nair@example.com",
        "+91-98480-00102",
        "whatsapp",
        1,
        "visit_scheduled",
        "high",
        2,
        "Kondapur",
        7_500_000,
        "Within 60 days",
        ["gym", "clubhouse", "security"],
        "Metro connectivity",
        "whatsapp",
        "Postponed to Saturday",
        "Fictional demo prospect: initially ₹70L, revised to ₹75L. Prefers WhatsApp over frequent calls.",
        days_ago=6,
    )
    karthik = _make_lead(
        "Karthik Reddy",
        "karthik.reddy@example.com",
        "+91-98480-00103",
        "listing_portal",
        0,
        "qualified",
        "medium",
        3,
        "Financial District",
        11_000_000,
        "Within 3 months",
        ["ev charging", "co-working", "clubhouse"],
        "ORR road connectivity",
        "email",
        None,
        "Fictional demo prospect: cares strongly about road connectivity and verified possession timelines.",
        days_ago=5,
    )

    # Record Priya's budget evolution history (₹70L -> ₹75L) so history is never erased!
    db.add(
        LeadRequirementHistory(
            organization_id=org.id,
            lead_id=priya.id,
            field_name="budget_max_inr",
            old_value=7_000_000,
            new_value=7_500_000,
            reason="Prospect revised budget upward during follow-up conversation (demo seed).",
            changed_by="agent:seed_demo",
            created_at=now - timedelta(days=2),
        )
    )
    db.add(
        LeadRequirementHistory(
            organization_id=org.id,
            lead_id=priya.id,
            field_name="site_visit_interest",
            old_value="Weekday evening visit",
            new_value="Postponed to Saturday",
            reason="Prospect postponed visit to Saturday (demo seed).",
            changed_by="agent:seed_demo",
            created_at=now - timedelta(days=2),
        )
    )

    # Additional realistic fictional leads
    other_leads = [
        _make_lead(
            "Meera Deshmukh",
            "meera.d@example.com",
            "+91-98480-00104",
            "ad_campaign",
            2,
            "new",
            "medium",
            3,
            "Kokapet",
            8_800_000,
            "Within 3 months",
            ["garden", "jogging track"],
            "ORR access",
            "whatsapp",
            None,
            "Ad campaign enquiry (fictional).",
            days_ago=1,
        ),
        _make_lead(
            "Siddharth Verma",
            "siddharth.v@example.com",
            "+91-98480-00105",
            "website_form",
            3,
            "contacted",
            "medium",
            2,
            "Kondapur",
            7_200_000,
            "Within 6 months",
            ["parking"],
            "Metro connectivity",
            "whatsapp",
            None,
            "Exploring options near HITEC Metro (fictional).",
            days_ago=2,
        ),
        _make_lead(
            "Lakshmi Menon",
            "lakshmi.m@example.com",
            "+91-98480-00106",
            "referral",
            4,
            "negotiation",
            "urgent",
            3,
            "Gachibowli",
            9_200_000,
            "Immediate / Ready to move",
            ["gym", "swimming pool"],
            "IT corridor proximity",
            "phone",
            "Completed first visit",
            "Comparing UrbanNest Skycrest payment plan with advisor (fictional).",
            days_ago=9,
        ),
        _make_lead(
            "Nikhil Joshi",
            "nikhil.j@example.com",
            "+91-98480-00107",
            "listing_portal",
            2,
            "nurture",
            "low",
            3,
            "Narsingi",
            7_800_000,
            "Within 6 months",
            ["play area"],
            "Road connectivity",
            "email",
            None,
            "Early stage family buyer (fictional).",
            days_ago=11,
        ),
        _make_lead(
            "Aditi Kapoor",
            "aditi.k@example.com",
            "+91-98480-00108",
            "ad_campaign",
            4,
            "converted",
            "high",
            2,
            "Madhapur",
            9_000_000,
            "Immediate / Ready to move",
            ["co-working", "metro"],
            "Metro connectivity",
            "whatsapp",
            "Visit completed & booked",
            "Closed demo booking with Kavya Iyer (fictional).",
            days_ago=14,
        ),
        _make_lead(
            "Rajeshwari Gupta",
            "rajeshwari.g@example.com",
            "+91-98480-00109",
            "manual",
            1,
            "lost",
            "low",
            2,
            "Kondapur",
            6_200_000,
            "Within 3 months",
            [],
            None,
            "phone",
            None,
            "Budget below current Kondapur demo catalogue range (fictional).",
            days_ago=12,
        ),
    ]

    # Persist property matches for featured prospects
    for ld in [arjun, priya, karthik, *other_leads[:3]]:
        match_properties_for_lead(db, ld, limit=3, persist_recommendations=True)

    # Seed realistic conversations
    conv_arjun = Conversation(
        organization_id=org.id,
        lead_id=arjun.id,
        channel="simulated",
        status="open",
        subject="Arjun Rao — 3 BHK Gachibowli Enquiry",
        last_message_at=now - timedelta(hours=18),
    )
    conv_priya = Conversation(
        organization_id=org.id,
        lead_id=priya.id,
        channel="simulated",
        status="handed_off",
        subject="Priya Nair — 2 BHK Kondapur (WhatsApp Pref)",
        last_message_at=now - timedelta(hours=8),
    )
    conv_karthik = Conversation(
        organization_id=org.id,
        lead_id=karthik.id,
        channel="simulated",
        status="open",
        subject="Karthik Reddy — 3 BHK Financial District",
        last_message_at=now - timedelta(days=1),
    )
    db.add_all([conv_arjun, conv_priya, conv_karthik])
    db.flush()

    seed_messages = [
        (
            conv_arjun,
            arjun,
            "inbound",
            "prospect",
            arjun.full_name,
            "Hi, I'm looking for a 3 BHK apartment in Gachibowli around ₹85 lakh. Hoping to finalize within 30 days.",
            now - timedelta(days=3),
        ),
        (
            conv_arjun,
            arjun,
            "outbound",
            "ai_agent",
            "LeadMind AI",
            "Thanks Arjun! Based on our demo catalogue, UrbanNest Skycrest Gachibowli (3 BHK, ₹82 L–₹91 L, Ready to move) matches closely. Would you like to schedule a site visit?",
            now - timedelta(days=3, minutes=-2),
        ),
        (
            conv_arjun,
            arjun,
            "inbound",
            "prospect",
            arjun.full_name,
            "Yes, interested in scheduling a visit. Also keep parking and gym in mind.",
            now - timedelta(hours=18),
        ),
        (
            conv_priya,
            priya,
            "inbound",
            "prospect",
            priya.full_name,
            "Hello, looking for a 2 BHK in Kondapur with a ₹70 lakh budget. Please send payment plans and metro connectivity. I prefer WhatsApp over frequent calls.",
            now - timedelta(days=5),
        ),
        (
            conv_priya,
            priya,
            "outbound",
            "ai_agent",
            "LeadMind AI",
            "Got it Priya — I'll stick to WhatsApp updates. UrbanNest MetroPark Kondapur (2 BHK, ₹69 L–₹76 L, 2.4 km to HITEC Metro) is a good fit. I've queued the demo payment plan for you.",
            now - timedelta(days=5, minutes=-2),
        ),
        (
            conv_priya,
            priya,
            "inbound",
            "prospect",
            priya.full_name,
            "Quick update: we revised our budget to ₹75 lakh and need to postpone our property visit to Saturday. Can you share matching available properties?",
            now - timedelta(hours=8),
        ),
        (
            conv_karthik,
            karthik,
            "inbound",
            "prospect",
            karthik.full_name,
            "Looking for a 3 BHK in Financial District under ₹1.1 crore. Main priorities are ORR road connectivity and possession dates.",
            now - timedelta(days=2),
        ),
        (
            conv_karthik,
            karthik,
            "outbound",
            "ai_agent",
            "LeadMind AI",
            "Thanks Karthik! UrbanNest Sovereign Financial District (3 BHK, ₹1.04 Cr–₹1.18 Cr, possession listed as Q4 2027) offers direct ORR Service Road access. Note that upper floor plans exceed ₹1.1 Cr slightly.",
            now - timedelta(days=2, minutes=-3),
        ),
    ]
    for conv, ld, direction, stype, sname, content, ts in seed_messages:
        db.add(
            Message(
                organization_id=org.id,
                conversation_id=conv.id,
                lead_id=ld.id,
                direction=direction,
                sender_type=stype,
                sender_name=sname,
                content=content,
                channel="simulated",
                delivery_status="simulated",
                ai_provider="seed_demo" if stype == "ai_agent" else None,
                ai_model="urbannest_fixture" if stype == "ai_agent" else None,
                memory_used=False,
                created_at=ts,
            )
        )

    # Seed follow-up tasks (due today, overdue, pending approval, upcoming)
    tasks = [
        FollowupTask(
            organization_id=org.id,
            lead_id=priya.id,
            assigned_exec_id=executives[1].id,
            conversation_id=conv_priya.id,
            idempotency_key="seed:priya:payment_plan",
            task_type="send_promised_info",
            title="Share revised ₹75L payment plan with Priya (WhatsApp)",
            reason="Prospect requested payment plan details and revised budget from ₹70L to ₹75L. Prefers WhatsApp.",
            suggested_message="Hi Priya, sharing the demo payment plan for UrbanNest MetroPark & Courtyard Kondapur within your updated ₹75L budget ahead of Saturday's visit.",
            channel="whatsapp",
            priority="high",
            status="pending_approval",
            requires_approval=True,
            scheduled_for=now - timedelta(hours=3),
            decision_context_json={"memory_used": True, "budget_revision": "₹70L -> ₹75L"},
        ),
        FollowupTask(
            organization_id=org.id,
            lead_id=arjun.id,
            assigned_exec_id=executives[0].id,
            conversation_id=conv_arjun.id,
            idempotency_key="seed:arjun:visit_slot",
            task_type="visit_confirmation",
            title="Confirm Gachibowli site visit slot — Arjun Rao",
            reason="Urgent 30-day timeline buyer interested in visiting UrbanNest Skycrest Gachibowli.",
            suggested_message="Hi Arjun, would tomorrow at 11 AM or 4 PM work for visiting UrbanNest Skycrest Gachibowli?",
            channel="whatsapp",
            priority="high",
            status="pending_approval",
            requires_approval=True,
            scheduled_for=now + timedelta(hours=2),
            decision_context_json={"memory_used": True},
        ),
        FollowupTask(
            organization_id=org.id,
            lead_id=karthik.id,
            assigned_exec_id=executives[0].id,
            conversation_id=conv_karthik.id,
            idempotency_key="seed:karthik:possession_sheet",
            task_type="send_promised_info",
            title="Send ORR connectivity & Q4 2027 possession summary — Karthik",
            reason="Prospect asked specifically for possession date and road connectivity facts.",
            suggested_message="Hi Karthik, attached is our verified demo fact sheet for UrbanNest Sovereign Financial District covering ORR Service Road connectivity and Q4 2027 possession milestones.",
            channel="email",
            priority="medium",
            status="scheduled",
            requires_approval=True,
            scheduled_for=now + timedelta(days=2),
            decision_context_json={"memory_used": True},
        ),
    ]
    db.add_all(tasks)

    # Seed appointment for Priya (Saturday demo visit)
    days_until_sat = (5 - now.weekday()) % 7 or 7
    saturday = (now + timedelta(days=days_until_sat)).replace(
        hour=5, minute=30, second=0, microsecond=0
    )
    db.add(
        Appointment(
            organization_id=org.id,
            lead_id=priya.id,
            property_id=properties["UN-KON-201"].id,
            assigned_exec_id=executives[1].id,
            title="Site visit (postponed to Saturday) — Priya Nair",
            scheduled_for=saturday,
            status="requested",
            channel="site_visit",
            notes="2 BHK Kondapur shortlist within ₹75L updated budget. Confirm via WhatsApp.",
        )
    )

    # Seed a realistic handoff briefing for Priya
    priya_brief = build_handoff_briefing(
        db,
        priya,
        trigger_type="site_visit_request",
        trigger_reason="Prospect postponed visit to Saturday and revised budget from ₹70L to ₹75L.",
        pending_promises=["Send updated payment plan via WhatsApp"],
        recommended_next_action="Confirm Saturday slot over WhatsApp (do not call repeatedly) and share ₹75L-fit Kondapur options.",
    )
    db.add(
        Handoff(
            organization_id=org.id,
            lead_id=priya.id,
            conversation_id=conv_priya.id,
            assigned_exec_id=executives[1].id,
            trigger_type="site_visit_request",
            trigger_reason="Visit postponed to Saturday; budget revised ₹70L -> ₹75L.",
            priority="high",
            status="assigned",
            briefing_json=priya_brief,
        )
    )

    db.add(
        AgentActivityLog(
            organization_id=org.id,
            lead_id=priya.id,
            conversation_id=conv_priya.id,
            action_type="demo_fixture_seeded",
            summary="Fictional UrbanNest Realty demo dataset initialized (not a live LLM or Hindsight run).",
            provider="seed_demo",
            model="urbannest_fixture",
            memory_used=False,
            status="success",
        )
    )
    db.commit()
    return {
        "organizations": 1,
        "executives": len(executives),
        "properties": len(properties),
        "leads": 9,
    }


def main() -> None:
    settings = get_settings()
    if not settings.seed_demo_data:
        print("Demo seeding is disabled (SEED_DEMO_DATA=false).")
        return
    session_factory = get_session_factory()
    with session_factory() as db:
        result = seed_urbannest_demo(db)
        print("Seed result:", result)


if __name__ == "__main__":
    main()
