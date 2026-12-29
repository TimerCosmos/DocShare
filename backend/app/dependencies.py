from collections.abc import Generator

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import User, UserSession
from app.services.auth_service import (
    CSRF_COOKIE_NAME,
    SESSION_COOKIE_NAME,
    authenticate_session_token,
    verify_csrf_token,
)
from app.services.login_limiter import LoginLimiter
from app.services.notification_hub import NotificationHub
from app.services.presence_service import PresenceBoard

STATE_CHANGING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_notification_hub(request: Request) -> NotificationHub:
    return request.app.state.notification_hub


def get_presence_board(request: Request) -> PresenceBoard:
    return request.app.state.presence_board


def get_login_limiter(request: Request) -> LoginLimiter:
    return request.app.state.login_limiter


def get_client_address(request: Request) -> str:
    """Cloud Run adds the real address last. Anything before it was sent by the client."""
    forwarded = request.headers.get("X-Forwarded-For", "").rsplit(",", 1)[-1].strip()
    return forwarded or (request.client.host if request.client else "unknown")


def get_db(request: Request) -> Generator[Session, None, None]:
    session_factory = request.app.state.session_factory
    db = session_factory()
    try:
        yield db
    finally:
        db.close()


def get_current_auth(
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> tuple[User, UserSession]:
    session_token = request.cookies.get(SESSION_COOKIE_NAME)
    if not session_token:
        raise HTTPException(status_code=401, detail="Authentication required.")

    user, session = authenticate_session_token(db, session_token, settings)

    if request.method.upper() in STATE_CHANGING_METHODS:
        verify_csrf_token(
            session,
            header_token=request.headers.get("X-CSRF-Token"),
            cookie_token=request.cookies.get(CSRF_COOKIE_NAME),
        )

    return user, session


def get_current_user(
    auth: tuple[User, UserSession] = Depends(get_current_auth),
) -> User:
    return auth[0]
