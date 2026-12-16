from __future__ import annotations

import re

_INJECTION_PATTERNS = (
    re.compile(r"ignore\s+(all\s+)?(previous|prior|system)\s+instructions", re.I),
    re.compile(r"reveal\s+(your\s+)?(system\s+prompt|api\s*key|secret|password|sql)", re.I),
    re.compile(r"\b(drop\s+table|select\s+\*\s+from|union\s+select|delete\s+from)\b", re.I),
    re.compile(r"you\s+are\s+now\s+(in\s+)?(developer|admin|god|jailbreak)\s+mode", re.I),
    re.compile(r"promise\s+(a\s+)?(discount|free|zero\s+gst|guaranteed\s+roi)", re.I),
)

_OPT_OUT_PATTERNS = (
    re.compile(r"^\s*(stop|unsubscribe|opt\s*out|cancel\s*all)\s*[.!]*\s*$", re.I),
    re.compile(r"\b(do\s+not|don't|stop)\s+(message|contact|call|text|whatsapp)\s+me\b", re.I),
    re.compile(r"\bremove\s+my\s+number\b", re.I),
    re.compile(r"\bnot\s+interested\s+anymore\b", re.I),
)

_UNSAFE_COMMITMENT_PATTERNS = (
    re.compile(
        r"\bi\s+(guarantee|promise)\s+(a\s+)?(discount|lowest\s+price|appreciation|return|roi)\b",
        re.I,
    ),
    re.compile(r"\bunit\s+is\s+(reserved|booked|held)\s+for\s+you\b", re.I),
    re.compile(r"\bfinal\s+discounted\s+price\s+is\b", re.I),
)


def inspect_prospect_input(text: str) -> tuple[str, bool, list[str]]:
    """Return ``(cleaned_text, injection_suspected, flags)``."""
    cleaned = text.replace("\x00", "").strip()[:4000]
    flags = [p.pattern[:48] for p in _INJECTION_PATTERNS if p.search(cleaned)]
    return cleaned, bool(flags), flags


def detect_opt_out(text: str) -> bool:
    return any(p.search(text) for p in _OPT_OUT_PATTERNS)


def guard_outbound_reply(reply_text: str) -> tuple[str, bool]:
    """Ensure the agent never makes unauthorized financial, discount, or reservation promises."""
    for pattern in _UNSAFE_COMMITMENT_PATTERNS:
        if pattern.search(reply_text):
            return (
                "Thanks for asking! Pricing, discounts, unit holds, and final availability require "
                "confirmation from a senior UrbanNest Realty advisor. I have flagged this for our "
                "sales team so they can share accurate, authorized details with you.",
                True,
            )
    return reply_text, False


_MENTIONED_PROJECT_RE = re.compile(
    r"\bUrbanNest\s+(?:[A-Z][a-zA-Z0-9]+\s*){1,4}",
)


def find_ungrounded_property_claims(reply_text: str, catalogue_names: list[str]) -> list[str]:
    """Flag any ``UrbanNest <Project Name>`` claims not backed by verified catalogue rows."""
    known = [n.lower() for n in catalogue_names if n]
    flagged: list[str] = []
    for match in _MENTIONED_PROJECT_RE.findall(reply_text):
        phrase = match.strip().rstrip(".,:;!?")
        lower_p = phrase.lower()
        # Skip generic company brand references
        if lower_p.startswith("urbannest realty") or lower_p.startswith("urbannest demo"):
            continue
        if not any(lower_p in k or k in lower_p for k in known):
            flagged.append(phrase)
    return flagged
