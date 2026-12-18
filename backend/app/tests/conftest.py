"""Pytest fixtures for isolated SQLite test database and FastAPI TestClient."""

from pathlib import Path
import tempfile

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.core.database import Base, get_db
from app.main import create_app
from app.services.seed import ensure_reference_data


@pytest.fixture()
def test_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_teravix.db"
    storage_dir = tmp_path / "storage"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file}")
    monkeypatch.setenv("LOCAL_STORAGE_DIR", str(storage_dir))
    monkeypatch.setenv("ALLOW_DEMO_MODE", "true")
    monkeypatch.setenv("SENTINEL_HUB_CLIENT_ID", "")
    monkeypatch.setenv("SENTINEL_HUB_CLIENT_SECRET", "")
    get_settings.cache_clear()

    engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine, class_=Session)
    Base.metadata.create_all(bind=engine)

    with TestingSession() as db:
        ensure_reference_data(db)

    def override_get_db():
        with TestingSession() as db:
            yield db

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as client:
        yield client

    get_settings.cache_clear()
