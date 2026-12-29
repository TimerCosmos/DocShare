from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
import logging
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from app.config import Settings, load_settings
from app.database import Base, create_db_engine, create_session_factory
from app.routes import (
    auth,
    comments,
    documents,
    fonts,
    health,
    notifications,
    presence,
    shares,
    versions,
)
from app.security_headers import SecurityHeadersMiddleware
from app.services.login_limiter import LoginLimiter
from app.services.notification_hub import NotificationHub
from app.services.presence_service import PresenceBoard
from app.services.seed_service import add_missing_columns, seed_initial_data


logger = logging.getLogger("uvicorn.error")


def create_app(database_url: str | None = None) -> FastAPI:
    settings: Settings = load_settings(database_url_override=database_url)
    if settings.is_production and settings.database_url.startswith("sqlite"):
        logger.warning(
            "DATABASE_URL is not set to Postgres: documents are lost when this container stops."
        )
    engine = create_db_engine(settings.database_url)
    session_factory = create_session_factory(engine)
    notification_hub = NotificationHub()

    @asynccontextmanager
    async def lifespan(_application: FastAPI) -> AsyncGenerator[None, None]:
        # Import models to register all SQLAlchemy tables before create_all
        import app.models  # noqa: F401

        add_missing_columns(engine)
        Base.metadata.create_all(bind=engine)
        with session_factory() as db:
            seed_initial_data(db, settings)
        yield
        engine.dispose()

    # The API explorer is a development tool. It also loads scripts that the live site blocks.
    explorer = {"docs_url": None, "redoc_url": None} if settings.is_production else {}
    application = FastAPI(title="DocShare API", lifespan=lifespan, **explorer)
    application.state.login_limiter = LoginLimiter()
    application.state.settings = settings
    application.state.engine = engine
    application.state.session_factory = session_factory
    application.state.notification_hub = notification_hub
    application.state.presence_board = PresenceBoard(notification_hub)

    application.add_middleware(SecurityHeadersMiddleware, https_only=settings.cookie_secure)
    if settings.cors_origins:
        application.add_middleware(
            CORSMiddleware,
            allow_origins=list(settings.cors_origins),
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    application.include_router(health.router, prefix="/api")
    application.include_router(auth.router, prefix="/api")
    application.include_router(documents.router, prefix="/api")
    application.include_router(comments.router, prefix="/api")
    application.include_router(fonts.router, prefix="/api")
    application.include_router(presence.router, prefix="/api")
    application.include_router(shares.router, prefix="/api")
    application.include_router(notifications.router, prefix="/api")
    application.include_router(versions.router, prefix="/api")

    @application.api_route(
        "/api/{full_path:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        include_in_schema=False,
    )
    def api_not_found(full_path: str) -> None:
        raise HTTPException(status_code=404, detail="Not found.")

    if settings.static_dir is not None:
        _mount_spa(application, settings.static_dir)

    return application


def _mount_spa(application: FastAPI, static_dir: Path) -> None:
    resolved_root = static_dir.resolve()
    index_file = resolved_root / "index.html"

    @application.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str) -> FileResponse:
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not found.")

        if full_path:
            candidate = (resolved_root / full_path).resolve()
            if candidate.is_file() and resolved_root in candidate.parents:
                return FileResponse(candidate)

        if index_file.is_file():
            return FileResponse(index_file)
        raise HTTPException(status_code=404, detail="Frontend build not found.")


app = create_app()
