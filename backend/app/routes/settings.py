from __future__ import annotations

from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.config import BASE_DIR
from app.models.db_models import User
from app.services.llm_service import get_ai_status, get_llm_provider, update_runtime_ai_config
from app.utils.security import get_current_user

router = APIRouter(prefix="/api/settings", tags=["Settings"])


class AIConfigUpdate(BaseModel):
    ai_provider: Optional[str] = None
    gemini_api_key: Optional[str] = None
    gemini_model: Optional[str] = None
    openai_api_key: Optional[str] = None
    openai_base_url: Optional[str] = None
    openai_model: Optional[str] = None
    persist_to_env: bool = True


def _persist_env_updates(updates: dict[str, str]) -> None:
    env_path = BASE_DIR / ".env"
    lines: list[str] = []
    if env_path.exists():
        lines = env_path.read_text(encoding="utf-8").splitlines()

    existing_keys = {}
    for idx, line in enumerate(lines):
        if "=" in line and not line.strip().startswith("#"):
            k = line.split("=", 1)[0].strip()
            existing_keys[k] = idx

    for key, val in updates.items():
        if key in existing_keys:
            lines[existing_keys[key]] = f"{key}={val}"
        else:
            lines.append(f"{key}={val}")

    env_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


@router.get("/ai")
def read_ai_settings(_user: User = Depends(get_current_user)):
    return get_ai_status()


@router.put("/ai")
def save_ai_settings(payload: AIConfigUpdate, _user: User = Depends(get_current_user)):
    if payload.ai_provider and payload.ai_provider not in ("gemini", "openai_compatible"):
        raise HTTPException(status_code=400, detail="ai_provider must be 'gemini' or 'openai_compatible'")

    update_runtime_ai_config(
        ai_provider=payload.ai_provider,
        gemini_api_key=payload.gemini_api_key,
        gemini_model=payload.gemini_model,
        openai_api_key=payload.openai_api_key,
        openai_base_url=payload.openai_base_url,
        openai_model=payload.openai_model,
    )

    if payload.persist_to_env:
        env_updates = {}
        if payload.ai_provider:
            env_updates["AI_PROVIDER"] = payload.ai_provider
        if payload.gemini_api_key:
            env_updates["GEMINI_API_KEY"] = payload.gemini_api_key.strip()
        if payload.gemini_model:
            env_updates["GEMINI_MODEL"] = payload.gemini_model.strip()
        if payload.openai_api_key:
            env_updates["OPENAI_API_KEY"] = payload.openai_api_key.strip()
        if payload.openai_base_url:
            env_updates["OPENAI_BASE_URL"] = payload.openai_base_url.strip()
        if payload.openai_model:
            env_updates["OPENAI_MODEL"] = payload.openai_model.strip()
        if env_updates:
            _persist_env_updates(env_updates)

    return {"message": "AI provider settings updated.", "status": get_ai_status()}


@router.post("/ai/test")
def test_ai_connection(_user: User = Depends(get_current_user)):
    try:
        provider = get_llm_provider()
        reply = provider.generate_text(
            "You are a diagnostic ping responder.",
            "Reply with exactly: DOCUMIND_OK",
            temperature=0.0,
        )
        return {
            "ok": True,
            "provider": provider.provider_name,
            "model": provider.model_name,
            "response": reply[:120],
        }
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
