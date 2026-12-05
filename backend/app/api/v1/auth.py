import logging
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session as DBSession

from app.api.deps import SESSION_COOKIE_NAME, ensure_utc, get_current_artisan, verify_csrf_origin
from app.core.config import get_settings
from app.core.rate_limit import auth_ip_limiter, client_ip_from_request
from app.core.security import (
    WEAK_PINS,
    dummy_verify,
    generate_recovery_code,
    generate_session_token,
    hash_secret,
    hash_session_token,
    verify_secret,
)
from app.db.database import get_db
from app.db.models import Artisan, Session as SessionModel, User
from app.schemas.auth import (
    ArtisanSummary,
    AuthResponse,
    LoginRequest,
    RecoverPinRequest,
    RegisterRequest,
    RegisterResponse,
)

logger = logging.getLogger("vanakart.auth")
router = APIRouter(prefix="/auth", tags=["Authentication"])


def _to_artisan_summary(artisan: Artisan) -> ArtisanSummary:
    return ArtisanSummary(
        artisan_id=artisan.id,
        user_id=artisan.user_id,
        artisan_code=artisan.artisan_code,
        display_name=artisan.user.display_name,
        preferred_language=artisan.user.preferred_language,  # type: ignore[arg-type]
        community_tribe=artisan.community_tribe,
        village=artisan.village,
        created_at=artisan.created_at,
    )


def _generate_unique_artisan_code(db: DBSession) -> str:
    for _ in range(50):
        # 6-digit numeric code in [100000, 999999]
        code = str(100000 + secrets.randbelow(900000))
        exists = db.query(Artisan.id).filter(Artisan.artisan_code == code).first()
        if not exists:
            return code
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail={"code": "ID_GENERATION_FAILED", "message": "Unable to assign Artisan ID. Please retry."},
    )


def _issue_session_cookie(db: DBSession, artisan: Artisan, response: Response) -> None:
    settings = get_settings()
    raw_token = generate_session_token()
    token_hash = hash_session_token(raw_token)
    expires_at = datetime.now(timezone.utc) + timedelta(hours=settings.session_ttl_hours)

    db.add(SessionModel(artisan_id=artisan.id, token_hash=token_hash, expires_at=expires_at))
    db.commit()

    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=settings.session_ttl_hours * 3600,
        path="/",
    )


@router.post("/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED)
def register_artisan(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: DBSession = Depends(get_db),
):
    verify_csrf_origin(request)
    auth_ip_limiter.check(f"register:{client_ip_from_request(request)}")

    if payload.pin in WEAK_PINS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "WEAK_PIN",
                "message": "Please choose a less common 4-digit PIN (avoid 0000, 1111, or 1234).",
            },
        )

    artisan_code = _generate_unique_artisan_code(db)
    recovery_code = generate_recovery_code()

    user = User(
        role="artisan",
        display_name=payload.display_name,
        preferred_language=payload.preferred_language,
        is_active=True,
    )
    db.add(user)
    db.flush()

    artisan = Artisan(
        user_id=user.id,
        artisan_code=artisan_code,
        pin_hash=hash_secret(payload.pin),
        recovery_code_hash=hash_secret(recovery_code),
        community_tribe=payload.community_tribe.strip() if payload.community_tribe else None,
        village=payload.village.strip() if payload.village else None,
    )
    db.add(artisan)
    db.commit()
    db.refresh(artisan)

    _issue_session_cookie(db, artisan, response)
    logger.info("Registered artisan_code=%s", artisan.artisan_code)

    return RegisterResponse(
        artisan=_to_artisan_summary(artisan),
        recovery_code=recovery_code,
        message="Artisan account created. Save your 6-digit Artisan ID and Recovery Code safely.",
    )


@router.post("/login", response_model=AuthResponse)
def login_artisan(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: DBSession = Depends(get_db),
):
    verify_csrf_origin(request)
    auth_ip_limiter.check(f"login:{client_ip_from_request(request)}")

    settings = get_settings()
    artisan = db.query(Artisan).filter(Artisan.artisan_code == payload.artisan_code).first()
    if not artisan or not artisan.user or not artisan.user.is_active:
        dummy_verify(payload.pin)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_CREDENTIALS", "message": "Incorrect Artisan ID or PIN."},
        )

    now = datetime.now(timezone.utc)
    locked_until = ensure_utc(artisan.locked_until)
    if locked_until and locked_until > now:
        remaining_sec = int((locked_until - now).total_seconds())
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail={
                "code": "ACCOUNT_LOCKED",
                "message": "Too many wrong PIN attempts. Please wait before trying again.",
                "retry_after_seconds": max(1, remaining_sec),
            },
        )

    if not verify_secret(payload.pin, artisan.pin_hash):
        artisan.failed_pin_attempts += 1
        if artisan.failed_pin_attempts >= settings.pin_max_attempts:
            artisan.locked_until = now + timedelta(minutes=settings.pin_lockout_minutes)
            db.commit()
            logger.warning("Artisan account locked due to repeated failed PINs: code=%s", artisan.artisan_code)
            raise HTTPException(
                status_code=status.HTTP_423_LOCKED,
                detail={
                    "code": "ACCOUNT_LOCKED",
                    "message": "Too many wrong PIN attempts. Account temporarily locked.",
                    "retry_after_seconds": settings.pin_lockout_minutes * 60,
                },
            )
        attempts_left = settings.pin_max_attempts - artisan.failed_pin_attempts
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "INVALID_CREDENTIALS",
                "message": "Incorrect Artisan ID or PIN.",
                "attempts_remaining": attempts_left,
            },
        )

    artisan.failed_pin_attempts = 0
    artisan.locked_until = None
    db.commit()

    _issue_session_cookie(db, artisan, response)
    logger.info("Artisan login succeeded: code=%s", artisan.artisan_code)

    return AuthResponse(
        artisan=_to_artisan_summary(artisan),
        message="Welcome back to VanaKart.",
    )


@router.post("/recover-pin")
def recover_pin(
    payload: RecoverPinRequest,
    request: Request,
    db: DBSession = Depends(get_db),
):
    verify_csrf_origin(request)
    auth_ip_limiter.check(f"recover:{client_ip_from_request(request)}")

    if payload.new_pin in WEAK_PINS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "WEAK_PIN",
                "message": "Please choose a less common 4-digit PIN (avoid 0000, 1111, or 1234).",
            },
        )

    artisan = db.query(Artisan).filter(Artisan.artisan_code == payload.artisan_code).first()
    if not artisan or not verify_secret(payload.recovery_code, artisan.recovery_code_hash):
        if not artisan:
            dummy_verify(payload.recovery_code)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_RECOVERY", "message": "Incorrect Artisan ID or Recovery Code."},
        )

    new_recovery_code = generate_recovery_code()
    artisan.pin_hash = hash_secret(payload.new_pin)
    artisan.recovery_code_hash = hash_secret(new_recovery_code)
    artisan.failed_pin_attempts = 0
    artisan.locked_until = None

    # Revoke existing sessions after PIN reset
    now = datetime.now(timezone.utc)
    (
        db.query(SessionModel)
        .filter(SessionModel.artisan_id == artisan.id, SessionModel.revoked_at.is_(None))
        .update({"revoked_at": now})
    )
    db.commit()

    return {
        "message": "PIN updated successfully. Save your new Recovery Code.",
        "new_recovery_code": new_recovery_code,
    }


@router.post("/logout")
def logout_artisan(
    request: Request,
    response: Response,
    vanakart_session: str | None = Cookie(default=None, alias=SESSION_COOKIE_NAME),
    db: DBSession = Depends(get_db),
):
    verify_csrf_origin(request)
    if vanakart_session:
        token_hash = hash_session_token(vanakart_session)
        session_row = (
            db.query(SessionModel)
            .filter(SessionModel.token_hash == token_hash, SessionModel.revoked_at.is_(None))
            .first()
        )
        if session_row:
            session_row.revoked_at = datetime.now(timezone.utc)
            db.commit()
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    return {"message": "Logged out safely."}


@router.get("/me", response_model=ArtisanSummary)
def get_me(artisan: Artisan = Depends(get_current_artisan)):
    return _to_artisan_summary(artisan)
