from __future__ import annotations

import json
import re
from abc import ABC, abstractmethod
from typing import Any, AsyncGenerator, Dict, Optional

import httpx
from google import genai
from google.genai import types

from app.config import get_settings


class LLMConfigurationError(RuntimeError):
    """Raised when the configured LLM provider is missing credentials or misconfigured."""


class LLMProviderError(RuntimeError):
    """Raised when an upstream LLM provider call fails."""


class LLMProvider(ABC):
    provider_name: str
    model_name: str

    @abstractmethod
    def generate_text(self, system_prompt: str, user_prompt: str, temperature: float = 0.1) -> str:
        raise NotImplementedError

    @abstractmethod
    def generate_json(self, system_prompt: str, user_prompt: str, temperature: float = 0.1) -> Dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    async def stream_text(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.1,
    ) -> AsyncGenerator[str, None]:
        raise NotImplementedError


def _extract_json_block(raw_text: str) -> Dict[str, Any]:
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        match = re.search(r"\{[\s\S]*\}", cleaned)
        if match:
            return json.loads(match.group(0))
        raise LLMProviderError("Model returned malformed JSON output. Please retry.")


class GeminiProvider(LLMProvider):
    def __init__(self, api_key: str, model_name: str = "gemini-2.5-flash") -> None:
        if not api_key or not api_key.strip():
            raise LLMConfigurationError(
                "GEMINI_API_KEY is not configured. Add your Gemini API key in backend/.env or the Settings page."
            )
        self.provider_name = "gemini"
        self.model_name = model_name
        self.client = genai.Client(api_key=api_key.strip())

    def generate_text(self, system_prompt: str, user_prompt: str, temperature: float = 0.1) -> str:
        try:
            response = self.client.models.generate_content(
                model=self.model_name,
                contents=user_prompt,
                config=types.GenerateContentConfig(
                    system_instruction=system_prompt,
                    temperature=temperature,
                ),
            )
            text = getattr(response, "text", None)
            if not text:
                raise LLMProviderError("Gemini returned an empty response.")
            return text.strip()
        except LLMProviderError:
            raise
        except Exception as exc:
            raise LLMProviderError(f"Gemini API error: {exc}") from exc

    def generate_json(self, system_prompt: str, user_prompt: str, temperature: float = 0.1) -> Dict[str, Any]:
        try:
            response = self.client.models.generate_content(
                model=self.model_name,
                contents=user_prompt,
                config=types.GenerateContentConfig(
                    system_instruction=system_prompt,
                    temperature=temperature,
                    response_mime_type="application/json",
                ),
            )
            text = getattr(response, "text", None)
            if not text:
                raise LLMProviderError("Gemini returned an empty JSON response.")
            return _extract_json_block(text)
        except LLMProviderError:
            raise
        except Exception as exc:
            raise LLMProviderError(f"Gemini JSON API error: {exc}") from exc

    async def stream_text(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.1,
    ) -> AsyncGenerator[str, None]:
        try:
            async for chunk in await self.client.aio.models.generate_content_stream(
                model=self.model_name,
                contents=user_prompt,
                config=types.GenerateContentConfig(
                    system_instruction=system_prompt,
                    temperature=temperature,
                ),
            ):
                piece = getattr(chunk, "text", None)
                if piece:
                    yield piece
        except Exception as exc:
            raise LLMProviderError(f"Gemini streaming error: {exc}") from exc


class OpenAICompatibleProvider(LLMProvider):
    """Modular adapter supporting OpenAI, Groq, Together, or local Ollama endpoints."""

    def __init__(self, api_key: str, base_url: str, model_name: str) -> None:
        if not api_key or not api_key.strip():
            raise LLMConfigurationError(
                "OPENAI_API_KEY is not configured for openai_compatible provider."
            )
        self.provider_name = "openai_compatible"
        self.api_key = api_key.strip()
        self.base_url = base_url.rstrip("/")
        self.model_name = model_name

    def generate_text(self, system_prompt: str, user_prompt: str, temperature: float = 0.1) -> str:
        try:
            with httpx.Client(timeout=90.0) as client:
                resp = client.post(
                    f"{self.base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {self.api_key}"},
                    json={
                        "model": self.model_name,
                        "temperature": temperature,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                )
                resp.raise_for_status()
                data = resp.json()
                return data["choices"][0]["message"]["content"].strip()
        except Exception as exc:
            raise LLMProviderError(f"OpenAI-compatible API error: {exc}") from exc

    def generate_json(self, system_prompt: str, user_prompt: str, temperature: float = 0.1) -> Dict[str, Any]:
        raw = self.generate_text(
            system_prompt + "\nReturn ONLY valid JSON with no markdown fences.",
            user_prompt,
            temperature=temperature,
        )
        return _extract_json_block(raw)

    async def stream_text(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.1,
    ) -> AsyncGenerator[str, None]:
        try:
            async with httpx.AsyncClient(timeout=120.0) as client:
                async with client.stream(
                    "POST",
                    f"{self.base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {self.api_key}"},
                    json={
                        "model": self.model_name,
                        "temperature": temperature,
                        "stream": True,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                ) as resp:
                    resp.raise_for_status()
                    async for line in resp.aiter_lines():
                        if not line.startswith("data: "):
                            continue
                        payload = line[6:].strip()
                        if payload == "[DONE]":
                            break
                        parsed = json.loads(payload)
                        delta = parsed["choices"][0]["delta"].get("content")
                        if delta:
                            yield delta
        except Exception as exc:
            raise LLMProviderError(f"OpenAI-compatible streaming error: {exc}") from exc


# Runtime override store (in-memory, updated via authenticated Settings endpoint)
_runtime_overrides: Dict[str, Optional[str]] = {
    "ai_provider": None,
    "gemini_api_key": None,
    "gemini_model": None,
    "openai_api_key": None,
    "openai_base_url": None,
    "openai_model": None,
}


def update_runtime_ai_config(
    ai_provider: Optional[str] = None,
    gemini_api_key: Optional[str] = None,
    gemini_model: Optional[str] = None,
    openai_api_key: Optional[str] = None,
    openai_base_url: Optional[str] = None,
    openai_model: Optional[str] = None,
) -> None:
    if ai_provider is not None:
        _runtime_overrides["ai_provider"] = ai_provider
    if gemini_api_key:
        _runtime_overrides["gemini_api_key"] = gemini_api_key
    if gemini_model:
        _runtime_overrides["gemini_model"] = gemini_model
    if openai_api_key:
        _runtime_overrides["openai_api_key"] = openai_api_key
    if openai_base_url:
        _runtime_overrides["openai_base_url"] = openai_base_url
    if openai_model:
        _runtime_overrides["openai_model"] = openai_model


def get_ai_status() -> Dict[str, Any]:
    settings = get_settings()
    provider = _runtime_overrides["ai_provider"] or settings.AI_PROVIDER
    gemini_key = _runtime_overrides["gemini_api_key"] or settings.GEMINI_API_KEY
    openai_key = _runtime_overrides["openai_api_key"] or settings.OPENAI_API_KEY
    return {
        "active_provider": provider,
        "gemini_configured": bool(gemini_key and gemini_key.strip()),
        "gemini_model": _runtime_overrides["gemini_model"] or settings.GEMINI_MODEL,
        "openai_configured": bool(openai_key and openai_key.strip()),
        "openai_base_url": _runtime_overrides["openai_base_url"] or settings.OPENAI_BASE_URL,
        "openai_model": _runtime_overrides["openai_model"] or settings.OPENAI_MODEL,
        "embedding_model": settings.EMBEDDING_MODEL,
        "database_backend": "postgresql" if settings.DATABASE_URL.startswith("postgres") else "sqlite",
    }


def get_llm_provider() -> LLMProvider:
    settings = get_settings()
    provider = (_runtime_overrides["ai_provider"] or settings.AI_PROVIDER).lower()
    if provider == "gemini":
        api_key = _runtime_overrides["gemini_api_key"] or settings.GEMINI_API_KEY
        model = _runtime_overrides["gemini_model"] or settings.GEMINI_MODEL
        return GeminiProvider(api_key=api_key, model_name=model)
    if provider == "openai_compatible":
        api_key = _runtime_overrides["openai_api_key"] or settings.OPENAI_API_KEY
        base_url = _runtime_overrides["openai_base_url"] or settings.OPENAI_BASE_URL
        model = _runtime_overrides["openai_model"] or settings.OPENAI_MODEL
        return OpenAICompatibleProvider(api_key=api_key, base_url=base_url, model_name=model)
    raise LLMConfigurationError(f"Unsupported AI_PROVIDER '{provider}'. Expected 'gemini' or 'openai_compatible'.")
