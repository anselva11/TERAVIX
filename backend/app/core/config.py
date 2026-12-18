"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Centralized TERAVIX backend settings."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "TERAVIX"
    APP_ENV: str = "development"
    APP_DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"

    DATABASE_URL: str = "sqlite:///./teravix_dev.db"

    JWT_SECRET_KEY: str = "teravix-dev-secret-change-in-production-32chars"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 720

    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_JWT_SECRET: str = ""
    SUPABASE_JWKS_URL: str = ""
    SUPABASE_STORAGE_BUCKET: str = "teravix-rasters"

    SENTINEL_HUB_CLIENT_ID: str = ""
    SENTINEL_HUB_CLIENT_SECRET: str = ""
    SENTINEL_HUB_TOKEN_URL: str = (
        "https://services.sentinel-hub.com/auth/realms/main/protocol/openid-connect/token"
    )
    SENTINEL_HUB_BASE_URL: str = "https://services.sentinel-hub.com"

    ALLOW_DEMO_MODE: bool = True
    LOCAL_STORAGE_DIR: str = "./storage"
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def is_postgres(self) -> bool:
        return self.DATABASE_URL.startswith("postgres")

    @property
    def sentinel_hub_configured(self) -> bool:
        return bool(self.SENTINEL_HUB_CLIENT_ID.strip() and self.SENTINEL_HUB_CLIENT_SECRET.strip())

    @property
    def supabase_configured(self) -> bool:
        return bool(self.SUPABASE_URL.strip() and (self.SUPABASE_JWT_SECRET.strip() or self.SUPABASE_JWKS_URL.strip()))

    @property
    def storage_path(self) -> Path:
        path = Path(self.LOCAL_STORAGE_DIR)
        path.mkdir(parents=True, exist_ok=True)
        return path

    @field_validator("LOCAL_STORAGE_DIR", mode="before")
    @classmethod
    def normalize_storage_dir(cls, v: str) -> str:
        return v or "./storage"


@lru_cache
def get_settings() -> Settings:
    return Settings()
