from __future__ import annotations

import uuid

from app.services.messaging.base import OutboundSendResult


class SimulatedMessagingProvider:
    """Standalone demo channel requiring zero external credentials."""

    channel_name = "simulated"

    async def send_message(
        self,
        *,
        recipient: str,
        content: str,
        metadata: dict[str, str] | None = None,
    ) -> OutboundSendResult:
        _ = (recipient, content, metadata)
        return OutboundSendResult(
            ok=True,
            channel="simulated",
            delivery_status="simulated",
            external_message_id=f"sim_{uuid.uuid4().hex[:16]}",
            simulated=True,
        )
