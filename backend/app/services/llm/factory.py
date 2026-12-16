from __future__ import annotations

from app.core.config import Settings, get_settings
from app.services.llm.base import LLMProvider
from app.services.llm.openai_compat import DisabledLLMProvider, OpenAICompatibleProvider


def build_llm_provider(settings: Settings | None = None) -> LLMProvider:
    cfg = settings or get_settings()
    if cfg.llm_provider == "disabled":
        return DisabledLLMProvider()
    return OpenAICompatibleProvider(cfg, provider_name=cfg.llm_provider)
