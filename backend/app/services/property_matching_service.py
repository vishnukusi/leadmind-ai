from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Lead, Property, PropertyPreference


def format_inr(amount: int | None) -> str:
    if amount is None:
        return "unspecified"
    if amount >= 10_000_000:
        return f"₹{amount / 10_000_000:.2f} Cr"
    if amount >= 100_000:
        return f"₹{amount / 100_000:.1f} L"
    return f"₹{amount:,}"


_ADJACENT_MICRO_MARKETS: dict[str, set[str]] = {
    "gachibowli": {"financial district", "kokapet", "kondapur", "nanakramguda", "madhapur"},
    "kondapur": {"gachibowli", "hitech city", "madhapur", "hafeezpet", "miyapur"},
    "financial district": {"gachibowli", "kokapet", "nanakramguda", "tellapur"},
    "kokapet": {"financial district", "gachibowli", "narsingi", "tellapur"},
    "narsingi": {"kokapet", "financial district", "manikonda"},
    "tellapur": {"kokapet", "financial district", "gachibowli", "nallagandla"},
    "hitech city": {"madhapur", "kondapur", "gachibowli"},
    "madhapur": {"hitech city", "kondapur", "gachibowli"},
}


@dataclass(slots=True)
class RankedPropertyMatch:
    property: Property
    match_type: str  # exact | approximate
    match_score: float
    within_budget: bool
    budget_delta_inr: int | None
    reasons: list[str]
    concerns: list[str]

    def to_summary_dict(self) -> dict[str, Any]:
        return {
            "property_id": str(self.property.id),
            "code": self.property.code,
            "name": self.property.name,
            "location": self.property.location,
            "configuration": self.property.configuration,
            "bedrooms": self.property.bedrooms,
            "price_min_inr": self.property.price_min_inr,
            "price_max_inr": self.property.price_max_inr,
            "price_label": f"{format_inr(self.property.price_min_inr)} – {format_inr(self.property.price_max_inr)}",
            "possession_date": self.property.possession_date,
            "availability_status": self.property.availability_status,
            "match_type": self.match_type,
            "match_score": round(self.match_score, 1),
            "within_budget": self.within_budget,
            "budget_delta_inr": self.budget_delta_inr,
            "reasons": self.reasons,
            "concerns": self.concerns,
            "is_demo_data": self.property.is_demo_data,
            "last_verified_at": self.property.last_verified_at.isoformat(),
        }


def match_properties_for_lead(
    db: Session,
    lead: Lead,
    *,
    limit: int = 5,
    persist_recommendations: bool = False,
) -> list[RankedPropertyMatch]:
    """Deterministic filtering & scoring strictly grounded in stored Property rows.

    Never fabricates pricing, availability, or possession dates.
    """
    props = list(
        db.scalars(
            select(Property)
            .where(Property.organization_id == lead.organization_id)
            .order_by(Property.name.asc())
        ).all()
    )
    if not props:
        return []

    target_loc = (lead.preferred_location or "").strip().lower()
    secondary_locs = {s.strip().lower() for s in (lead.secondary_locations_json or []) if s}
    target_budget = lead.budget_max_inr or lead.budget_min_inr
    target_bhk = lead.bedrooms
    target_type = (lead.property_type or "").strip().lower()
    wanted_amenities = {a.strip().lower() for a in (lead.amenities_json or []) if a}
    conn_pref = (lead.connectivity_preferences or "").strip().lower()
    timeline = (lead.purchase_timeline or "").strip().lower()

    results: list[RankedPropertyMatch] = []
    for prop in props:
        score = 0.0
        reasons: list[str] = []
        concerns: list[str] = []
        exact_checks: list[bool] = []

        if prop.availability_status == "sold_out":
            concerns.append("Currently marked sold out in catalogue.")
            score -= 40.0
            exact_checks.append(False)
        elif prop.availability_status == "limited":
            concerns.append("Limited units available (verify with salesperson).")

        # Location scoring
        prop_loc = prop.location.strip().lower()
        prop_micro = (prop.micro_market or "").strip().lower()
        if target_loc:
            if (
                prop_loc == target_loc
                or target_loc in prop_loc
                or prop_loc in target_loc
                or prop_micro == target_loc
            ):
                score += 35.0
                reasons.append(f"Located directly in preferred area ({prop.location}).")
                exact_checks.append(True)
            elif prop_loc in secondary_locs:
                score += 25.0
                reasons.append(f"Matches secondary preferred area ({prop.location}).")
                exact_checks.append(False)
            elif prop_loc in _ADJACENT_MICRO_MARKETS.get(target_loc, set()):
                score += 18.0
                reasons.append(
                    f"Adjacent micro-market to {lead.preferred_location} ({prop.location})."
                )
                concerns.append(f"Outside primary requested area ({lead.preferred_location}).")
                exact_checks.append(False)
            else:
                score -= 10.0
                concerns.append(f"Located in {prop.location}, not {lead.preferred_location}.")
                exact_checks.append(False)

        # Bedroom scoring
        if target_bhk is not None:
            if prop.bedrooms == target_bhk:
                score += 25.0
                reasons.append(f"Exact configuration match ({prop.bedrooms} BHK).")
                exact_checks.append(True)
            elif abs(prop.bedrooms - target_bhk) == 1:
                score += 6.0
                concerns.append(f"Offers {prop.bedrooms} BHK vs requested {target_bhk} BHK.")
                exact_checks.append(False)
            else:
                score -= 20.0
                concerns.append(f"Bedroom mismatch ({prop.bedrooms} BHK vs {target_bhk} BHK).")
                exact_checks.append(False)

        # Property type
        if target_type and target_type in prop.property_type.lower():
            score += 8.0
            reasons.append(f"Matches property type ({prop.property_type}).")

        # Budget scoring (explicit delta reporting)
        within_budget = True
        budget_delta: int | None = None
        if target_budget is not None and target_budget > 0:
            if prop.price_min_inr <= target_budget:
                within_budget = True
                if prop.price_max_inr <= target_budget:
                    score += 30.0
                    budget_delta = prop.price_max_inr - target_budget
                    reasons.append(
                        f"Comfortably within budget ({format_inr(prop.price_min_inr)}–{format_inr(prop.price_max_inr)} vs {format_inr(target_budget)})."
                    )
                else:
                    score += 24.0
                    budget_delta = prop.price_min_inr - target_budget
                    reasons.append(
                        f"Starting price {format_inr(prop.price_min_inr)} fits within {format_inr(target_budget)} budget."
                    )
                    concerns.append(
                        f"Upper configurations reach {format_inr(prop.price_max_inr)} ({format_inr(prop.price_max_inr - target_budget)} above budget)."
                    )
                exact_checks.append(True)
            else:
                within_budget = False
                budget_delta = prop.price_min_inr - target_budget
                pct_over = budget_delta / target_budget
                if pct_over <= 0.12:
                    score += 10.0
                    concerns.append(
                        f"Slightly above budget by {format_inr(budget_delta)} (starts at {format_inr(prop.price_min_inr)})."
                    )
                else:
                    score -= 15.0
                    concerns.append(
                        f"Outside budget by {format_inr(budget_delta)} (starts at {format_inr(prop.price_min_inr)} vs {format_inr(target_budget)})."
                    )
                exact_checks.append(False)

        # Amenities & connectivity bonus
        prop_amenities = {a.strip().lower() for a in (prop.amenities_json or [])}
        overlap = wanted_amenities & prop_amenities
        if overlap:
            score += min(12.0, 4.0 * len(overlap))
            reasons.append(f"Includes requested amenities: {', '.join(sorted(overlap))}.")

        if conn_pref and prop.connectivity_info:
            prop_conn = prop.connectivity_info.lower()
            matched_terms = [
                kw
                for kw in (
                    "metro",
                    "orr",
                    "outer ring",
                    "road",
                    "it corridor",
                    "hitech",
                    "airport",
                    "school",
                )
                if kw in conn_pref and kw in prop_conn
            ]
            if matched_terms:
                score += 8.0
                reasons.append(
                    f"Connectivity highlight matches interest ({', '.join(matched_terms)})."
                )

        # Possession vs urgent timeline awareness
        if timeline and ("30" in timeline or "immediate" in timeline or "ready" in timeline):
            poss = (prop.possession_date or "").lower()
            if "ready" in poss:
                score += 10.0
                reasons.append("Ready-to-move aligns with urgent purchase timeline.")
            elif poss:
                concerns.append(
                    f"Possession listed as {prop.possession_date} (confirm against urgent timeline)."
                )

        if not reasons:
            reasons.append(
                "In active demo catalogue; add more lead requirements to refine matching."
            )

        is_exact = bool(exact_checks) and all(exact_checks) and score >= 50.0
        clamped_score = max(0.0, min(100.0, score))
        results.append(
            RankedPropertyMatch(
                property=prop,
                match_type="exact" if is_exact else "approximate",
                match_score=clamped_score,
                within_budget=within_budget,
                budget_delta_inr=budget_delta,
                reasons=reasons,
                concerns=concerns,
            )
        )

    results.sort(
        key=lambda r: (r.match_type == "exact", r.within_budget, r.match_score), reverse=True
    )
    top = results[:limit]

    if persist_recommendations:
        for item in top:
            existing = db.scalar(
                select(PropertyPreference).where(
                    PropertyPreference.organization_id == lead.organization_id,
                    PropertyPreference.lead_id == lead.id,
                    PropertyPreference.property_id == item.property.id,
                )
            )
            if existing is None:
                db.add(
                    PropertyPreference(
                        organization_id=lead.organization_id,
                        lead_id=lead.id,
                        property_id=item.property.id,
                        preference_type="recommended",
                        match_type=item.match_type,
                        match_score=item.match_score,
                        match_reason="; ".join(item.reasons[:3]),
                        details_json={
                            "concerns": item.concerns,
                            "within_budget": item.within_budget,
                        },
                    )
                )
            else:
                existing.match_type = item.match_type
                existing.match_score = item.match_score
                existing.match_reason = "; ".join(item.reasons[:3])
                existing.details_json = {
                    "concerns": item.concerns,
                    "within_budget": item.within_budget,
                }
        db.flush()

    return top


def get_property_by_id(db: Session, org_id: uuid.UUID, property_id: uuid.UUID) -> Property | None:
    return db.scalar(
        select(Property).where(Property.organization_id == org_id, Property.id == property_id)
    )
