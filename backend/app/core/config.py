from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parents[2]
PROJECT_ROOT = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    app_debug: bool = False
    app_secret_key: str = "dev-only-insecure-change-in-env"
    pii_encryption_key: str = ""

    database_url: str = f"sqlite:///{BACKEND_DIR / 'vanakart.db'}"
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    groq_api_key: str = ""
    groq_whisper_model: str = "whisper-large-v3"
    groq_llm_model: str = "openai/gpt-oss-120b"

    rembg_model: str = "u2netp"
    rembg_enabled: bool = True
    rembg_timeout_seconds: int = 25

    storage_dir: str = str(BACKEND_DIR / "storage")
    max_image_bytes: int = 5 * 1024 * 1024
    max_audio_bytes: int = 2 * 1024 * 1024

    session_ttl_hours: int = 168
    pin_max_attempts: int = 5
    pin_lockout_minutes: int = 15
    cookie_secure: bool = False

    @field_validator("database_url", mode="before")
    @classmethod
    def resolve_sqlite_relative(cls, value: str) -> str:
        if isinstance(value, str) and value.startswith("sqlite:///./"):
            rel = value.replace("sqlite:///./", "", 1)
            return f"sqlite:///{BACKEND_DIR / rel}"
        return value

    @field_validator("storage_dir", mode="before")
    @classmethod
    def resolve_storage_dir(cls, value: str) -> str:
        p = Path(value)
        if not p.is_absolute():
            return str((BACKEND_DIR / p).resolve())
        return str(p)

    @property
    def cors_origins(self) -> List[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def storage_path(self) -> Path:
        return Path(self.storage_dir)


@lru_cache
def get_settings() -> Settings:
    return Settings()
