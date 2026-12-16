from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol


@dataclass(slots=True)
class LLMResponse:
    ok: bool
    provider: str
    model: str
    content: str = ""
    parsed_json: dict[str, Any] | None = None
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    latency_ms: int = 0
    error_message: str | None = None
    extra: dict[str, Any] = field(default_factory=dict)


class LLMProvider(Protocol):
    provider_name: str
    model_name: str

    def is_configured(self) -> bool: ...

    async def complete_json(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.2,
        max_tokens: int = 900,
    ) -> LLMResponse: ...
