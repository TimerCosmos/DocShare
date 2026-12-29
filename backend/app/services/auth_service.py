from datetime import datetime, timedelta, timezone
import hmac
import secrets
from uuid import UUID

from fastapi import HTTPException
import jwt
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.config import Settings
from app.models import User, UserSession, utc_now
from app.services.password_service import (
    DUMMY_PASSWORD_HASH,
    hash_password,
    normalize_and_validate_email,
    validate_password_strength,
    verify_password,
)

JWT_ALGORITHM = "HS256"
SESSION_COOKIE_NAME = "docshare_session"
CSRF_COOKIE_NAME = "docshare_csrf"


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def _sign_session_jwt(session: UserSession, settings: Settings) -> str:
    payload = {
        "sub": str(session.user_id),
        "jti": str(session.id),
        "iat": _as_utc(session.created_at),
        "exp": _as_utc(session.expires_at),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=JWT_ALGORITHM)


def create_session(db: Session, user: User, settings: Settings) -> tuple[str, UserSession]:
    now = utc_now()
    session = UserSession(
        user_id=user.id,
        csrf_token=secrets.token_urlsafe(32),
        created_at=now,
        expires_at=now + timedelta(hours=settings.jwt_expire_hours),
        revoked_at=None,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    token = _sign_session_jwt(session, settings)
    return token, session


def authenticate_session_token(
    db: Session,
    token: str,
    settings: Settings,
) -> tuple[User, UserSession]:
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[JWT_ALGORITHM])
        user_id = int(payload["sub"])
        session_id = UUID(str(payload["jti"]))
    except (jwt.PyJWTError, KeyError, ValueError, TypeError) as exc:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired session. Please sign in again.",
        ) from exc

    session = db.scalar(
        select(UserSession)
        .options(joinedload(UserSession.user))
        .where(UserSession.id == session_id, UserSession.user_id == user_id)
    )
    if session is None or session.user is None:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired session. Please sign in again.",
        )

    if session.revoked_at is not None or _as_utc(session.expires_at) <= utc_now():
        raise HTTPException(
            status_code=401,
            detail="Session has expired or been signed out. Please sign in again.",
        )

    return session.user, session


def verify_csrf_token(
    session: UserSession,
    *,
    header_token: str | None,
    cookie_token: str | None,
) -> None:
    if not header_token or not cookie_token:
        raise HTTPException(status_code=403, detail="Missing CSRF token.")
    if not (
        hmac.compare_digest(header_token, cookie_token)
        and hmac.compare_digest(header_token, session.csrf_token)
    ):
        raise HTTPException(status_code=403, detail="Invalid CSRF token.")


def register_user(
    db: Session,
    *,
    name: str,
    email: str,
    password: str,
    settings: Settings,
) -> tuple[str, User, UserSession]:
    clean_name = name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Please enter your name.")
    if len(clean_name) > 120:
        raise HTTPException(status_code=400, detail="Name must be at most 120 characters.")

    normalized_email = normalize_and_validate_email(email)
    validate_password_strength(password)

    existing = db.scalar(select(User).where(func.lower(User.email) == normalized_email))
    if existing is not None:
        raise HTTPException(
            status_code=409,
            detail="An account with this email address already exists.",
        )

    user = User(
        email=normalized_email,
        name=clean_name,
        password_hash=hash_password(password),
        created_at=utc_now(),
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="An account with this email address already exists.",
        ) from exc

    db.refresh(user)
    token, session = create_session(db, user, settings)
    return token, user, session


def login_with_password(
    db: Session,
    *,
    email: str,
    password: str,
    settings: Settings,
) -> tuple[str, User, UserSession]:
    normalized_email = email.strip().lower()
    user = db.scalar(select(User).where(func.lower(User.email) == normalized_email))

    # Always run scrypt verification to mitigate user-enumeration timing attacks.
    candidate_hash = user.password_hash if user is not None else DUMMY_PASSWORD_HASH
    password_ok = verify_password(password, candidate_hash)

    if user is None or not password_ok:
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password.",
        )

    token, session = create_session(db, user, settings)
    return token, user, session


def revoke_session(db: Session, session: UserSession) -> None:
    session.revoked_at = utc_now()
    db.add(session)
    db.commit()
