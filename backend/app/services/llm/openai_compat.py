from __future__ import annotations

import asyncio
import json
import re
import time

import httpx

from app.core.config import Settings
from app.services.llm.base import LLMResponse

_KEY_LEAK_RE = re.compile(r"(gsk_[A-Za-z0-9_-]{12,}|sk-[A-Za-z0-9_-]{12,}|Bearer\s+\S+)")
_TRY_AGAIN_RE = re.compile(r"try again in\s+(\d+(?:\.\d+)?)\s*(ms|s)\b", re.IGNORECASE)


def _parse_retry_after_seconds(resp: httpx.Response, attempt: int, max_wait: float = 12.0) -> float:
    header = resp.headers.get("retry-after")
    if header:
        try:
            return min(max(float(header.strip()), 0.1), max_wait)
        except ValueError:
            pass
    if resp.status_code == 429:
        match = _TRY_AGAIN_RE.search(resp.text or "")
        if match:
            value = float(match.group(1))
            if match.group(2).lower() == "ms":
                value /= 1000.0
            return min(max(value + 0.35, 0.25), max_wait)
    return min(0.5 * (2**attempt), max_wait)


def _redact_secret(text: str, api_key: str) -> str:
    redacted = text.replace(api_key, "[REDACTED]") if api_key else text
    return _KEY_LEAK_RE.sub("[REDACTED]", redacted)


def _strip_json_fences(text: str) -> str:
    stripped = text.strip()
    if stripped.startswith("```"):
        lines = stripped.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        return "\n".join(lines).strip()
    return stripped


class OpenAICompatibleProvider:
    """Provider-independent JSON chat client supporting Groq, OpenAI, and compatible endpoints."""

    def __init__(self, settings: Settings, provider_name: str | None = None) -> None:
        self.provider_name = provider_name or settings.llm_provider
        self.model_name = settings.llm_model
        self._api_key = settings.llm_api_key.strip()
        self._base_url = settings.llm_base_url.rstrip("/")
        self._timeout = settings.llm_timeout_seconds
        self._max_retries = settings.llm_max_retries

    def is_configured(self) -> bool:
        return self.provider_name != "disabled" and bool(self._api_key) and bool(self._base_url)

    async def complete_json(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.2,
        max_tokens: int = 900,
    ) -> LLMResponse:
        if not self.is_configured():
            return LLMResponse(
                ok=False,
                provider=self.provider_name,
                model=self.model_name,
                error_message="LLM API key or endpoint is not configured.",
            )

        payload = {
            "model": self.model_name,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        headers = {
            "Authorization": f"Bearer {self._api_key}",
            "Content-Type": "application/json",
        }
        url = f"{self._base_url}/chat/completions"
        started = time.perf_counter()
        last_error = "Unknown LLM error"

        for attempt in range(self._max_retries + 1):
            try:
                async with httpx.AsyncClient(timeout=self._timeout) as client:
                    resp = await client.post(url, json=payload, headers=headers)
                if resp.status_code in (429, 500, 502, 503, 504) and attempt < self._max_retries:
                    await asyncio.sleep(_parse_retry_after_seconds(resp, attempt))
                    continue
                if resp.status_code >= 400:
                    return LLMResponse(
                        ok=False,
                        provider=self.provider_name,
                        model=self.model_name,
                        latency_ms=int((time.perf_counter() - started) * 1000),
                        error_message=f"HTTP {resp.status_code}: {_redact_secret(resp.text[:300], self._api_key)}",
                    )
                data = resp.json()
                choice = (data.get("choices") or [{}])[0]
                raw_content = (choice.get("message") or {}).get("content") or ""
                usage = data.get("usage") or {}
                elapsed = int((time.perf_counter() - started) * 1000)
                try:
                    parsed = json.loads(_strip_json_fences(raw_content))
                    if not isinstance(parsed, dict):
                        raise ValueError("LLM response JSON root must be an object.")
                except Exception as parse_exc:
                    return LLMResponse(
                        ok=False,
                        provider=self.provider_name,
                        model=self.model_name,
                        content=raw_content,
                        prompt_tokens=usage.get("prompt_tokens"),
                        completion_tokens=usage.get("completion_tokens"),
                        latency_ms=elapsed,
                        error_message=f"Invalid structured JSON response: {parse_exc}",
                    )
                return LLMResponse(
                    ok=True,
                    provider=self.provider_name,
                    model=str(data.get("model") or self.model_name),
                    content=raw_content,
                    parsed_json=parsed,
                    prompt_tokens=usage.get("prompt_tokens"),
                    completion_tokens=usage.get("completion_tokens"),
                    latency_ms=elapsed,
                )
            except (httpx.TimeoutException, httpx.NetworkError) as exc:
                last_error = f"{type(exc).__name__}: {str(exc)[:200]}"
                if attempt < self._max_retries:
                    await asyncio.sleep(0.5 * (2**attempt))
                    continue
            except Exception as exc:
                return LLMResponse(
                    ok=False,
                    provider=self.provider_name,
                    model=self.model_name,
                    latency_ms=int((time.perf_counter() - started) * 1000),
                    error_message=f"{type(exc).__name__}: {str(exc)[:240]}",
                )

        return LLMResponse(
            ok=False,
            provider=self.provider_name,
            model=self.model_name,
            latency_ms=int((time.perf_counter() - started) * 1000),
            error_message=last_error,
        )


class DisabledLLMProvider:
    provider_name = "disabled"
    model_name = "none"

    def is_configured(self) -> bool:
        return False

    async def complete_json(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.2,
        max_tokens: int = 900,
    ) -> LLMResponse:
        return LLMResponse(
            ok=False,
            provider="disabled",
            model="none",
            error_message="LLM provider is disabled.",
        )
