from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol


@dataclass(slots=True)
class OutboundSendResult:
    ok: bool
    channel: str
    delivery_status: str  # delivered | sent | queued | simulated | failed
    external_message_id: str | None = None
    error_message: str | None = None
    simulated: bool = False
    retryable: bool = True


class MessagingProvider(Protocol):
    channel_name: str

    async def send_message(
        self,
        *,
        recipient: str,
        content: str,
        metadata: dict[str, str] | None = None,
    ) -> OutboundSendResult: ...
