from __future__ import annotations

import re
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

from app.models import Lead
from app.services.property_matching_service import RankedPropertyMatch, format_inr


class ExtractedRequirements(BaseModel):
    property_type: str | None = Field(default=None, max_length=60)
    bedrooms: int | None = Field(default=None, ge=1, le=10)
    preferred_location: str | None = Field(default=None, max_length=120)
    budget_min_inr: int | None = Field(default=None, ge=0, le=500_000_000)
    budget_max_inr: int | None = Field(default=None, ge=0, le=500_000_000)
    purchase_timeline: str | None = Field(default=None, max_length=120)
    amenities: list[str] = Field(default_factory=list)
    connectivity_preferences: str | None = Field(default=None, max_length=300)
    preferred_channel: Literal["whatsapp", "phone", "email", "simulated", "web_chat"] | None = None
    site_visit_interest: str | None = Field(default=None, max_length=160)

    @model_validator(mode="after")
    def _validate_budget_range(self) -> ExtractedRequirements:
        if (
            self.budget_min_inr is not None
            and self.budget_max_inr is not None
            and self.budget_min_inr > self.budget_max_inr
        ):
            raise ValueError("budget_min_inr cannot exceed budget_max_inr.")
        return self


class FollowupSuggestion(BaseModel):
    should_create: bool = False
    task_type: str = "follow_up_message"
    title: str = Field(default="", max_length=180)
    reason: str = Field(default="", max_length=600)
    delay_hours: int = Field(default=24, ge=1, le=336)
    priority: Literal["low", "medium", "high", "urgent"] = "medium"
    suggested_message: str | None = None

    @model_validator(mode="before")
    @classmethod
    def _coerce_unused_nulls(cls, data: Any) -> Any:
        if isinstance(data, dict):
            cleaned = dict(data)
            if cleaned.get("task_type") is None:
                cleaned["task_type"] = "follow_up_message"
            if cleaned.get("title") is None:
                cleaned["title"] = ""
            if cleaned.get("reason") is None:
                cleaned["reason"] = ""
            if cleaned.get("priority") is None:
                cleaned["priority"] = "medium"
            dh = cleaned.get("delay_hours")
            if dh is None or (isinstance(dh, (int, float)) and dh < 1):
                cleaned["delay_hours"] = 24
            elif isinstance(dh, (int, float)) and dh > 336:
                cleaned["delay_hours"] = 336
            return cleaned
        return data


class HandoffSuggestion(BaseModel):
    should_escalate: bool = False
    trigger_type: str = "site_visit_request"
    trigger_reason: str = Field(default="", max_length=600)
    priority: Literal["low", "medium", "high", "urgent"] = "high"

    @model_validator(mode="before")
    @classmethod
    def _coerce_unused_nulls(cls, data: Any) -> Any:
        if isinstance(data, dict):
            cleaned = dict(data)
            if cleaned.get("trigger_type") is None:
                cleaned["trigger_type"] = "site_visit_request"
            if cleaned.get("trigger_reason") is None:
                cleaned["trigger_reason"] = ""
            if cleaned.get("priority") is None:
                cleaned["priority"] = "high"
            return cleaned
        return data


class AgentDecisionSchema(BaseModel):
    reply: str = Field(min_length=1, max_length=2500)
    extracted: ExtractedRequirements = Field(default_factory=ExtractedRequirements)
    memory_facts_to_retain: list[str] = Field(default_factory=list)
    promises_made: list[str] = Field(default_factory=list)
    objections: list[str] = Field(default_factory=list)
    followup: FollowupSuggestion = Field(default_factory=FollowupSuggestion)
    handoff: HandoffSuggestion = Field(default_factory=HandoffSuggestion)
    confidence: float = Field(default=0.75, ge=0.0, le=1.0)


_KNOWN_LOCATIONS = [
    ("financial district", "Financial District"),
    ("gachibowli", "Gachibowli"),
    ("kondapur", "Kondapur"),
    ("kokapet", "Kokapet"),
    ("narsingi", "Narsingi"),
    ("tellapur", "Tellapur"),
    ("nanakramguda", "Nanakramguda"),
    ("hitech city", "Hitech City"),
    ("madhapur", "Madhapur"),
    ("manikonda", "Manikonda"),
    ("nallagandla", "Nallagandla"),
    ("miyapur", "Miyapur"),
    ("jubilee hills", "Jubilee Hills"),
    ("banjara hills", "Banjara Hills"),
]

_AMENITY_KEYWORDS = [
    "gym",
    "pool",
    "swimming pool",
    "clubhouse",
    "parking",
    "ev charging",
    "play area",
    "security",
    "power backup",
    "garden",
    "jogging track",
    "co-working",
]


def _parse_budget_inr(text: str) -> int | None:
    # Match crore expressions like "1.1 cr" or "1.2 crore"
    cr = re.search(r"(?:₹|rs\.?|inr|\s|^)(\d+(?:\.\d+)?)\s*(?:cr|crore|crores)\b", text, re.I)
    if cr:
        return int(round(float(cr.group(1)) * 10_000_000))
    # Match lakh expressions like "75 lakh", "85L", "₹70 lakhs"
    lakh = re.search(
        r"(?:₹|rs\.?|inr|\s|^)(\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|lacs|l)\b", text, re.I
    )
    if lakh:
        val = float(lakh.group(1))
        if 5 <= val <= 999:
            return int(round(val * 100_000))
    return None


def extract_requirements_deterministically(text: str) -> ExtractedRequirements:
    """Strict regex/keyword extractor used ONLY when no LLM API key is configured."""
    lower = text.lower()
    req = ExtractedRequirements()

    bhk = re.search(r"\b([1-5])\s*bhk\b", lower)
    if bhk:
        req.bedrooms = int(bhk.group(1))
        req.property_type = "apartment"
    if "villa" in lower:
        req.property_type = "villa"
    elif "plot" in lower:
        req.property_type = "plot"
    elif any(k in lower for k in ("apartment", "flat", "bhk")):
        req.property_type = "apartment"

    for key, label in _KNOWN_LOCATIONS:
        if key in lower:
            req.preferred_location = label
            break

    budget = _parse_budget_inr(text)
    if budget is not None:
        req.budget_max_inr = budget

    if any(k in lower for k in ("30 days", "within a month", "within 30", "1 month")):
        req.purchase_timeline = "Within 30 days"
    elif any(k in lower for k in ("immediate", "ready to move", "asap")):
        req.purchase_timeline = "Immediate / Ready to move"
    elif "2 months" in lower or "60 days" in lower:
        req.purchase_timeline = "Within 60 days"
    elif "3 months" in lower or "90 days" in lower:
        req.purchase_timeline = "Within 3 months"
    elif "6 months" in lower:
        req.purchase_timeline = "Within 6 months"

    amenities = [a for a in _AMENITY_KEYWORDS if a in lower]
    if amenities:
        req.amenities = amenities

    conn_hits = []
    for kw, label in (
        ("metro", "Metro connectivity"),
        ("orr", "ORR access"),
        ("outer ring", "Outer Ring Road access"),
        ("road", "Road connectivity"),
        ("airport", "Airport access"),
        ("it corridor", "IT corridor proximity"),
        ("school", "Near schools"),
    ):
        if kw in lower:
            conn_hits.append(label)
    if conn_hits:
        req.connectivity_preferences = ", ".join(conn_hits)

    if "whatsapp" in lower and any(
        k in lower for k in ("prefer", "only", "over call", "don't call", "avoid call", "message")
    ):
        req.preferred_channel = "whatsapp"
    elif "email" in lower and "prefer" in lower:
        req.preferred_channel = "email"

    visit_match = re.search(
        r"(saturday|sunday|monday|tuesday|wednesday|thursday|friday|tomorrow|this weekend|next weekend)",
        lower,
    )
    if any(k in lower for k in ("visit", "tour", "see the property", "site visit")):
        if "postpone" in lower or "move" in lower or "reschedul" in lower:
            day = visit_match.group(1).title() if visit_match else "a later date"
            req.site_visit_interest = f"Postponed to {day}"
        elif visit_match:
            req.site_visit_interest = f"Requested visit ({visit_match.group(1).title()})"
        else:
            req.site_visit_interest = "Interested in site visit"

    return req


def build_deterministic_decision(
    *,
    lead: Lead,
    message: str,
    recalled_memories: list[dict[str, Any]],
    matches: list[RankedPropertyMatch],
    memory_enabled: bool,
    injection_suspected: bool,
    prior_snapshot: dict[str, Any] | None = None,
) -> AgentDecisionSchema:
    """Clearly labeled deterministic fallback when LLM_API_KEY is absent."""
    lower = message.lower()
    extracted = extract_requirements_deterministically(message)

    if injection_suspected:
        return AgentDecisionSchema(
            reply=(
                "I can only help with UrbanNest Realty residential property enquiries, "
                "requirements, and scheduling visits. Could you share what type of home or "
                "area in Hyderabad you're looking for?"
            ),
            extracted=ExtractedRequirements(),
            handoff=HandoffSuggestion(
                should_escalate=False,
                trigger_type="low_confidence",
                trigger_reason="Suspicious prompt-injection pattern detected in inbound message.",
                priority="medium",
            ),
            confidence=0.4,
        )

    effective_bhk = extracted.bedrooms or (lead.bedrooms if memory_enabled else None)
    effective_loc = extracted.preferred_location or (
        lead.preferred_location if memory_enabled else None
    )
    effective_budget = extracted.budget_max_inr or (lead.budget_max_inr if memory_enabled else None)
    effective_channel = extracted.preferred_channel or (
        lead.preferred_channel if memory_enabled else "whatsapp"
    )
    effective_visit = extracted.site_visit_interest or (
        lead.site_visit_interest if memory_enabled else None
    )

    parts: list[str] = []
    facts: list[str] = []
    promises: list[str] = []
    objections: list[str] = []
    changed_notes: list[str] = []

    if memory_enabled:
        prev_budget = (
            prior_snapshot.get("budget_max_inr")
            if prior_snapshot is not None
            else lead.budget_max_inr
        )
        prev_loc = (
            prior_snapshot.get("preferred_location")
            if prior_snapshot is not None
            else lead.preferred_location
        )
        if extracted.budget_max_inr and prev_budget and extracted.budget_max_inr != prev_budget:
            changed_notes.append(
                f"updated your budget from {format_inr(prev_budget)} to {format_inr(extracted.budget_max_inr)}"
            )
            facts.append(
                f"Budget revised from {format_inr(prev_budget)} to {format_inr(extracted.budget_max_inr)}."
            )
        if (
            extracted.preferred_location
            and prev_loc
            and extracted.preferred_location.lower() != prev_loc.lower()
        ):
            changed_notes.append(
                f"shifted your preferred area from {prev_loc} to {extracted.preferred_location}"
            )
            facts.append(
                f"Preferred location changed from {prev_loc} to {extracted.preferred_location}."
            )
        if extracted.site_visit_interest and "postponed" in extracted.site_visit_interest.lower():
            changed_notes.append(f"noted your visit update ({extracted.site_visit_interest})")
            facts.append(f"Site visit update: {extracted.site_visit_interest}.")

    # Greeting & context recall transparency
    if memory_enabled and (changed_notes or recalled_memories or effective_loc or effective_bhk):
        lead_first = lead.full_name.split()[0]
        if changed_notes:
            parts.append(f"Thanks {lead_first} — I've {' and '.join(changed_notes)}.")
        else:
            rec_bits = []
            if effective_bhk:
                rec_bits.append(f"{effective_bhk} BHK")
            if effective_loc:
                rec_bits.append(f"in {effective_loc}")
            if effective_budget:
                rec_bits.append(f"around {format_inr(effective_budget)}")
            context_phrase = " ".join(rec_bits) if rec_bits else "your earlier search"
            parts.append(
                f"Welcome back {lead_first}! Remembering your search for {context_phrase}:"
            )
    else:
        parts.append("Thanks for reaching out to UrbanNest Realty!")

    # Facts to retain (durable, distilled)
    if extracted.bedrooms or extracted.preferred_location or extracted.budget_max_inr:
        summary_bits = []
        if extracted.bedrooms:
            summary_bits.append(f"{extracted.bedrooms} BHK")
        if extracted.property_type:
            summary_bits.append(extracted.property_type)
        if extracted.preferred_location:
            summary_bits.append(f"in {extracted.preferred_location}")
        if extracted.budget_max_inr:
            summary_bits.append(f"budget {format_inr(extracted.budget_max_inr)}")
        if extracted.purchase_timeline:
            summary_bits.append(f"timeline: {extracted.purchase_timeline}")
        facts.append("Prospect requirement: " + ", ".join(summary_bits) + ".")
    if extracted.preferred_channel:
        facts.append(f"Prefers communication via {extracted.preferred_channel}.")
    if extracted.connectivity_preferences:
        facts.append(f"Connectivity interest: {extracted.connectivity_preferences}.")

    # Payment plan / brochure promises
    followup = FollowupSuggestion()
    if "payment plan" in lower or "brochure" in lower:
        item_label = (
            "payment plan and brochure"
            if ("payment plan" in lower and "brochure" in lower)
            else ("payment plan details" if "payment plan" in lower else "property brochure")
        )
        promises.append(f"Share verified {item_label}")
        facts.append(f"Requested {item_label}.")
        followup = FollowupSuggestion(
            should_create=True,
            task_type="send_promised_info",
            title=f"Send promised {item_label} to {lead.full_name}",
            reason=f"Prospect asked for {item_label} during conversation.",
            delay_hours=4,
            priority="high",
            suggested_message=(
                f"Hi {lead.full_name.split()[0]}, sharing the demo {item_label} for your "
                f"{effective_bhk or ''} BHK options"
                f"{f' in {effective_loc}' if effective_loc else ''}. Let us know if you have questions!"
            ),
        )
        parts.append(f"I've logged a follow-up to share the {item_label} via {effective_channel}.")

    # Property recommendations strictly from DB catalogue
    ask_properties = any(
        k in lower
        for k in (
            "option",
            "property",
            "properties",
            "available",
            "suggest",
            "show",
            "recommend",
            "apartment",
        )
    )
    if ask_properties and matches:
        top = matches[:2]
        prop_lines = []
        for m in top:
            p = m.property
            tag = "Exact match" if m.match_type == "exact" else "Approximate match"
            budget_note = (
                "within budget"
                if m.within_budget
                else f"above budget by {format_inr(m.budget_delta_inr)}"
            )
            prop_lines.append(
                f"• {p.name} ({p.location}, {p.configuration}, "
                f"{format_inr(p.price_min_inr)}–{format_inr(p.price_max_inr)}, "
                f"possession: {p.possession_date or 'verify with advisor'}) — {tag}, {budget_note} [Demo Catalogue]"
            )
        parts.append(
            "Here are matching options from our current demo catalogue:\n" + "\n".join(prop_lines)
        )
    elif ask_properties and not matches:
        parts.append(
            "We don't have a matching unit in the current demo catalogue yet — let me confirm with our sales team."
        )

    # Objections detection
    if any(
        k in lower
        for k in (
            "expensive",
            "too high",
            "over budget",
            "stretch",
            "far",
            "complaint",
            "delay",
            "unhappy",
        )
    ):
        objections.append(f"Prospect raised concern: {message[:180]}")

    # Escalation / Handoff detection
    handoff = HandoffSuggestion()
    if any(k in lower for k in ("human", "agent", "person", "call me", "salesperson", "manager")):
        handoff = HandoffSuggestion(
            should_escalate=True,
            trigger_type="human_requested",
            trigger_reason="Prospect explicitly requested a human salesperson.",
            priority="high",
        )
        parts.append(
            "I'm handing you over to a senior UrbanNest Realty advisor with your full brief so you won't need to repeat anything."
        )
    elif any(
        k in lower for k in ("complaint", "disappointed", "refund", "terrible", "angry", "cheat")
    ):
        handoff = HandoffSuggestion(
            should_escalate=True,
            trigger_type="complaint",
            trigger_reason="Sensitive complaint detected — human intervention required.",
            priority="urgent",
        )
        parts.append(
            "I'm sorry about that experience. I've escalated this immediately to our team manager."
        )
    elif any(
        k in lower
        for k in ("negotiate", "discount", "best price", "final price", "offer", "booking")
    ):
        handoff = HandoffSuggestion(
            should_escalate=True,
            trigger_type="negotiation",
            trigger_reason="Pricing negotiation or booking commitment requires human authorization.",
            priority="high",
        )
        parts.append(
            "Pricing negotiations and booking terms are handled directly by our sales advisors. I've created a handoff brief for them."
        )
    elif extracted.site_visit_interest:
        handoff = HandoffSuggestion(
            should_escalate=True,
            trigger_type="site_visit_request",
            trigger_reason=f"Site visit activity: {extracted.site_visit_interest}.",
            priority="high",
        )
        if not followup.should_create:
            followup = FollowupSuggestion(
                should_create=True,
                task_type="visit_confirmation",
                title=f"Confirm site visit — {lead.full_name}",
                reason=f"Prospect mentioned visit scheduling: {extracted.site_visit_interest}.",
                delay_hours=12,
                priority="high",
                suggested_message=(
                    f"Hi {lead.full_name.split()[0]}, confirming your site visit plan ({extracted.site_visit_interest})"
                    f"{f' for {effective_loc}' if effective_loc else ''}. Shall we lock a convenient time slot?"
                ),
            )
        parts.append(
            f"I've noted your site visit preference ({extracted.site_visit_interest}) and prepared a handover brief for our advisor to confirm the slot."
        )

    # Smart next question: avoid repeating already-known facts when memory is enabled!
    missing: list[str] = []
    if not effective_bhk:
        missing.append("preferred configuration (e.g., 2 BHK or 3 BHK)")
    if not effective_loc:
        missing.append("preferred area in Hyderabad")
    if not effective_budget:
        missing.append("approximate budget")
    if (
        not (lead.purchase_timeline if memory_enabled else extracted.purchase_timeline)
        and not effective_visit
    ):
        missing.append("target purchase timeline")

    if missing and not handoff.should_escalate:
        ask_slice = missing[:2]
        parts.append(
            f"To shortlist the best options, could you share your {' and '.join(ask_slice)}?"
        )

    return AgentDecisionSchema(
        reply="\n\n".join(parts),
        extracted=extracted,
        memory_facts_to_retain=facts,
        promises_made=promises,
        objections=objections,
        followup=followup,
        handoff=handoff,
        confidence=0.82 if memory_enabled else 0.62,
    )
