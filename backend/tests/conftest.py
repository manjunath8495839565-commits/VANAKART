import io
import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault("COOKIE_SECURE", "false")

from app.core.config import get_settings
from app.core.rate_limit import auth_ip_limiter
from app.db.database import Base, engine
from app.main import create_app


@pytest.fixture(autouse=True)
def reset_db_and_limits(tmp_path, monkeypatch):
    db_file = tmp_path / "test_vanakart.db"
    storage_dir = tmp_path / "storage"
    storage_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file}")
    monkeypatch.setenv("STORAGE_DIR", str(storage_dir))
    monkeypatch.setenv("REMBG_ENABLED", "false")
    get_settings.cache_clear()

    from app.db import database as db_mod
    from sqlalchemy import create_engine, event
    from sqlalchemy.orm import sessionmaker

    test_engine = create_engine(
        f"sqlite:///{db_file}", connect_args={"check_same_thread": False}
    )

    @event.listens_for(test_engine, "connect")
    def _pragmas(conn, _):
        c = conn.cursor()
        c.execute("PRAGMA foreign_keys=ON;")
        c.close()

    TestSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    monkeypatch.setattr(db_mod, "engine", test_engine)
    monkeypatch.setattr(db_mod, "SessionLocal", TestSessionLocal)

    Base.metadata.create_all(bind=test_engine)
    auth_ip_limiter.reset()
    yield
    Base.metadata.drop_all(bind=test_engine)
    test_engine.dispose()
    get_settings.cache_clear()


@pytest.fixture
def client():
    app = create_app()
    with TestClient(app) as c:
        yield c


def make_test_jpeg_bytes() -> bytes:
    img = Image.new("RGB", (240, 240), color=(42, 110, 68))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()
