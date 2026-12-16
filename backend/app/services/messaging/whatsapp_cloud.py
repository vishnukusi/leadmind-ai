from __future__ import annotations

import os
import re

import httpx

from app.core.config import Settings
from app.services.messaging.base import OutboundSendResult

_TOKEN_RE = re.compile(r"(Bearer\s+\S+|EAA[A-Za-z0-9_-]{12,})")


def _redact(text: str, token: str) -> str:
    cleaned = text.replace(token, "[REDACTED]") if token else text
    return _TOKEN_RE.sub("[REDACTED]", cleaned)


def resolve_org_whatsapp_token(settings: Settings, env_key: str | None) -> str:
    """Resolve an organization's WhatsApp access token from an allowlisted env var or global setting."""
    if env_key:
        key = env_key.strip()
        # Only allow explicit WHATSAPP_TOKEN_* env keys to avoid arbitrary secret exfiltration.
        if key.startswith("WHATSAPP_TOKEN_") and key.replace("_", "").isalnum():
            val = os.environ.get(key, "").strip()
            if val:
                return val
    return settings.whatsapp_access_token.strip()


class WhatsAppCloudProvider:
    """Official Meta WhatsApp Business Cloud API adapter.

    Never uses unofficial automation or browser scraping.
    """

    channel_name = "whatsapp"

    def __init__(
        self,
        settings: Settings,
        *,
        phone_number_id: str | None = None,
        access_token: str | None = None,
    ) -> None:
        self._enabled = settings.whatsapp_enabled
        self._phone_number_id = (
            phone_number_id.strip()
            if phone_number_id is not None
            else settings.whatsapp_phone_number_id.strip()
        )
        self._access_token = (
            access_token.strip()
            if access_token is not None
            else settings.whatsapp_access_token.strip()
        )
        self._version = settings.whatsapp_graph_api_version.strip()

    def is_configured(self) -> bool:
        return bool(self._enabled and self._phone_number_id and self._access_token)

    async def send_message(
        self,
        *,
        recipient: str,
        content: str,
        metadata: dict[str, str] | None = None,
    ) -> OutboundSendResult:
        _ = metadata
        if not self.is_configured():
            return OutboundSendResult(
                ok=False,
                channel="whatsapp",
                delivery_status="failed",
                error_message=(
                    "WhatsApp Cloud API is not configured. "
                    "Set WHATSAPP_ENABLED=true, an active organization phone_number_id, "
                    "and a valid access token."
                ),
                retryable=False,
            )
        cleaned_phone = "".join(ch for ch in recipient if ch.isdigit())
        if len(cleaned_phone) < 10:
            return OutboundSendResult(
                ok=False,
                channel="whatsapp",
                delivery_status="failed",
                error_message="Recipient phone number is invalid for WhatsApp delivery.",
                retryable=False,
            )
        url = f"https://graph.facebook.com/{self._version}/{self._phone_number_id}/messages"
        payload = {
            "messaging_product": "whatsapp",
            "to": cleaned_phone,
            "type": "text",
            "text": {"preview_url": False, "body": content[:4096]},
        }
        headers = {
            "Authorization": f"Bearer {self._access_token}",
            "Content-Type": "application/json",
        }
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(url, json=payload, headers=headers)
            if resp.status_code >= 400:
                retryable = resp.status_code in (408, 429) or resp.status_code >= 500
                return OutboundSendResult(
                    ok=False,
                    channel="whatsapp",
                    delivery_status="failed",
                    error_message=f"WhatsApp API HTTP {resp.status_code}: {_redact(resp.text[:240], self._access_token)}",
                    retryable=retryable,
                )
            data = resp.json()
            msg_id = ((data.get("messages") or [{}])[0]).get("id")
            return OutboundSendResult(
                ok=True,
                channel="whatsapp",
                delivery_status="sent",
                external_message_id=msg_id,
                simulated=False,
            )
        except (httpx.TimeoutException, httpx.NetworkError) as exc:
            return OutboundSendResult(
                ok=False,
                channel="whatsapp",
                delivery_status="failed",
                error_message=f"{type(exc).__name__}: {_redact(str(exc)[:200], self._access_token)}",
                retryable=True,
            )
        except Exception as exc:
            return OutboundSendResult(
                ok=False,
                channel="whatsapp",
                delivery_status="failed",
                error_message=f"{type(exc).__name__}: {_redact(str(exc)[:200], self._access_token)}",
                retryable=False,
            )
