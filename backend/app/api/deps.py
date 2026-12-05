from datetime import datetime, timezone
from typing import Optional
from urllib.parse import urlparse

from fastapi import Cookie, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session as DBSession

from app.core.config import get_settings
from app.core.security import hash_session_token
from app.db.database import get_db
from app.db.models import Artisan, Session as SessionModel

SESSION_COOKIE_NAME = "vanakart_session"


def ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def verify_csrf_origin(request: Request) -> None:
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return
    settings = get_settings()
    origin = request.headers.get("origin")
    referer = request.headers.get("referer")
    candidate = origin
    if not candidate and referer:
        parsed = urlparse(referer)
        if parsed.scheme and parsed.netloc:
            candidate = f"{parsed.scheme}://{parsed.netloc}"
    if candidate:
        allowed = set(settings.cors_origins)
        host = request.headers.get("host")
        if host:
            allowed.add(f"http://{host}")
            allowed.add(f"https://{host}")
        if candidate not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "CSRF_ORIGIN_MISMATCH", "message": "Request origin not allowed."},
            )


def get_current_artisan(
    request: Request,
    vanakart_session: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE_NAME),
    db: DBSession = Depends(get_db),
) -> Artisan:
    verify_csrf_origin(request)
    if not vanakart_session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "NOT_AUTHENTICATED", "message": "Please log in with your Artisan ID and PIN."},
        )

    token_hash = hash_session_token(vanakart_session)
    session_row = (
        db.query(SessionModel)
        .filter(SessionModel.token_hash == token_hash, SessionModel.revoked_at.is_(None))
        .first()
    )
    if not session_row:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_SESSION", "message": "Session expired. Please log in again."},
        )

    now = datetime.now(timezone.utc)
    expires_at = ensure_utc(session_row.expires_at)
    if expires_at is None or expires_at <= now:
        session_row.revoked_at = now
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "SESSION_EXPIRED", "message": "Session expired. Please log in again."},
        )

    artisan = db.query(Artisan).filter(Artisan.id == session_row.artisan_id).first()
    if not artisan or not artisan.user or not artisan.user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "ACCOUNT_INACTIVE", "message": "Artisan account is unavailable."},
        )

    request.state.session_id = session_row.id
    return artisan
