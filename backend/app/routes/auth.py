from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.config import Settings
from app.dependencies import (
    get_client_address,
    get_current_auth,
    get_current_user,
    get_db,
    get_login_limiter,
    get_settings,
)
from app.models import User, UserSession
from app.schemas import AuthSessionResponse, LoginRequest, RegisterRequest, UserOut
from app.services import auth_service, share_service
from app.services.auth_service import CSRF_COOKIE_NAME, SESSION_COOKIE_NAME
from app.services.login_limiter import LoginLimiter

router = APIRouter(tags=["auth"])


def _set_auth_cookies(
    response: Response,
    *,
    session_token: str,
    csrf_token: str,
    settings: Settings,
) -> None:
    max_age = settings.jwt_expire_hours * 3600
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=session_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=max_age,
        path="/",
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf_token,
        httponly=False,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=max_age,
        path="/",
    )


def _clear_auth_cookies(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/",
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
    )
    response.delete_cookie(
        key=CSRF_COOKIE_NAME,
        path="/",
        httponly=False,
        secure=settings.cookie_secure,
        samesite="lax",
    )


@router.post(
    "/register",
    response_model=AuthSessionResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(
    payload: RegisterRequest,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthSessionResponse:
    session_token, user, session = auth_service.register_user(
        db,
        name=payload.name,
        email=payload.email,
        password=payload.password,
        settings=settings,
    )
    _set_auth_cookies(
        response,
        session_token=session_token,
        csrf_token=session.csrf_token,
        settings=settings,
    )
    return AuthSessionResponse(
        user=UserOut.model_validate(user),
        csrf_token=session.csrf_token,
    )


@router.post("/login", response_model=AuthSessionResponse)
def login(
    payload: LoginRequest,
    response: Response,
    address: str = Depends(get_client_address),
    limiter: LoginLimiter = Depends(get_login_limiter),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthSessionResponse:
    email = payload.email.strip().lower()
    limiter.check(address, email)
    try:
        session_token, user, session = auth_service.login_with_password(
            db,
            email=email,
            password=payload.password,
            settings=settings,
        )
    except HTTPException:
        limiter.record_failure(address, email)
        raise
    limiter.clear(address, email)
    _set_auth_cookies(
        response,
        session_token=session_token,
        csrf_token=session.csrf_token,
        settings=settings,
    )
    return AuthSessionResponse(
        user=UserOut.model_validate(user),
        csrf_token=session.csrf_token,
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    auth: tuple[User, UserSession] = Depends(get_current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Response:
    _, session = auth
    auth_service.revoke_session(db, session)
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    _clear_auth_cookies(response, settings)
    return response


@router.get("/me", response_model=AuthSessionResponse)
def me(
    response: Response,
    auth: tuple[User, UserSession] = Depends(get_current_auth),
    settings: Settings = Depends(get_settings),
) -> AuthSessionResponse:
    user, session = auth
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=session.csrf_token,
        httponly=False,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=settings.jwt_expire_hours * 3600,
        path="/",
    )
    return AuthSessionResponse(
        user=UserOut.model_validate(user),
        csrf_token=session.csrf_token,
    )


@router.get("/users/search", response_model=list[UserOut])
def search_users(
    q: str = Query(default="", max_length=120),
    document_id: UUID | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[UserOut]:
    matches = share_service.search_collaborators(
        db,
        current_user,
        query=q,
        document_id=document_id,
    )
    return [UserOut.model_validate(user) for user in matches]
