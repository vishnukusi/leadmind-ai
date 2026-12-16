from __future__ import annotations

import secrets
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_ROOT_ENV = Path(__file__).resolve().parents[3] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", str(_ROOT_ENV)),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application
    app_name: str = "LeadMind AI"
    app_version: str = "0.1.0"
    app_env: Literal["development", "test", "staging", "production"] = "development"
    debug: bool = False
    api_v1_prefix: str = "/api/v1"

    # Security
    secret_key: str = Field(default_factory=lambda: secrets.token_urlsafe(48))
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 7
    cookie_secure: bool = False
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    rate_limit_enabled: bool = True
    rate_limit_per_minute: int = 120
    auth_rate_limit_per_minute: int = 20

    # Database (authoritative transactional store)
    database_url: str = (
        "postgresql+psycopg://leadmind:leadmind_dev_password_change_me@localhost:5432/leadmind"
    )
    db_pool_size: int = 10
    db_max_overflow: int = 20
    db_echo: bool = False

    # Hindsight Persistent Memory (Vectorize)
    hindsight_enabled: bool = True
    hindsight_api_url: str = "http://localhost:8888"
    hindsight_api_key: str = ""
    hindsight_timeout_seconds: float = 15.0
    hindsight_recall_budget: Literal["low", "mid", "high"] = "mid"
    hindsight_reflect_budget: Literal["low", "mid", "high"] = "low"

    # LLM Provider (provider-independent)
    llm_provider: Literal["groq", "openai", "openai_compatible", "disabled"] = "groq"
    llm_api_key: str = ""
    llm_base_url: str = "https://api.groq.com/openai/v1"
    llm_model: str = "llama-3.3-70b-versatile"
    llm_timeout_seconds: float = 25.0
    llm_max_retries: int = 2
    allow_deterministic_fallback: bool = True

    # Messaging channels
    simulated_channel_enabled: bool = True
    whatsapp_enabled: bool = False
    whatsapp_phone_number_id: str = ""
    whatsapp_access_token: str = ""
    whatsapp_verify_token: str = ""
    whatsapp_app_secret: str = ""
    whatsapp_graph_api_version: str = "v21.0"

    # Worker / Follow-up policy defaults
    worker_poll_interval_seconds: int = 30
    worker_max_retries: int = 3
    followup_min_hours_between_contacts: int = 24
    followup_max_per_week: int = 3

    # Demo seeding (empty by default; set DEMO_ADMIN_PASSWORD in .env for local demo seed)
    seed_demo_data: bool = True
    demo_admin_email: str = "admin@urbannest-demo.example.com"
    demo_admin_password: str = ""

    @field_validator("cors_origins")
    @classmethod
    def _clean_origins(cls, v: str) -> str:
        return v.strip()

    @model_validator(mode="after")
    def _validate_production_secrets(self) -> Settings:
        if self.app_env == "production":
            if len(self.secret_key) < 32 or "change-me" in self.secret_key.lower():
                raise ValueError("SECRET_KEY must be at least 32 random characters in production.")
            if self.debug:
                raise ValueError("DEBUG must be false in production.")
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
