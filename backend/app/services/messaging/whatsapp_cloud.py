from __future__ import annotations

import httpx

from app.core.config import Settings
from app.services.messaging.base import OutboundSendResult


class WhatsAppCloudProvider:
    """Official Meta WhatsApp Business Cloud API adapter.

    Never uses unofficial automation or browser scraping.
    """

    channel_name = "whatsapp"

    def __init__(self, settings: Settings) -> None:
        self._enabled = settings.whatsapp_enabled
        self._phone_number_id = settings.whatsapp_phone_number_id.strip()
        self._access_token = settings.whatsapp_access_token.strip()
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
                    "Set WHATSAPP_ENABLED=true, WHATSAPP_PHONE_NUMBER_ID, and WHATSAPP_ACCESS_TOKEN."
                ),
            )
        cleaned_phone = "".join(ch for ch in recipient if ch.isdigit())
        if len(cleaned_phone) < 10:
            return OutboundSendResult(
                ok=False,
                channel="whatsapp",
                delivery_status="failed",
                error_message="Recipient phone number is invalid for WhatsApp delivery.",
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
                return OutboundSendResult(
                    ok=False,
                    channel="whatsapp",
                    delivery_status="failed",
                    error_message=f"WhatsApp API HTTP {resp.status_code}: {resp.text[:240]}",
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
        except Exception as exc:
            return OutboundSendResult(
                ok=False,
                channel="whatsapp",
                delivery_status="failed",
                error_message=f"{type(exc).__name__}: {str(exc)[:200]}",
            )
