from dataclasses import dataclass
import os
from pathlib import Path


def _load_dotenv_if_present() -> None:
    """Load simple KEY=VALUE pairs from a local .env file without overriding existing env vars."""
    candidates = [
        Path(__file__).resolve().parents[2] / ".env",
        Path(__file__).resolve().parents[1] / ".env",
    ]
    for env_path in candidates:
        if not env_path.is_file():
            continue
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value
        break


def _parse_bool(raw: str | None, default: bool = False) -> bool:
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def normalize_database_url(url: str) -> str:
    """Ensure PostgreSQL URLs use the psycopg 3 SQLAlchemy dialect."""
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    return url


DEV_JWT_SECRET = "dev-only-insecure-secret-change-me"
MIN_JWT_SECRET_LENGTH = 32


def _load_jwt_secret(*, is_production: bool) -> str:
    """Return the signing secret, refusing to start production with a guessable one."""
    secret = os.getenv("JWT_SECRET") or DEV_JWT_SECRET
    if is_production and (secret == DEV_JWT_SECRET or len(secret) < MIN_JWT_SECRET_LENGTH):
        raise RuntimeError(
            "JWT_SECRET must be set to a random value of at least "
            f"{MIN_JWT_SECRET_LENGTH} characters when APP_ENV=production."
        )
    return secret


@dataclass(frozen=True)
class Settings:
    is_production: bool
    database_url: str
    jwt_secret: str
    jwt_expire_hours: int
    cookie_secure: bool
    demo_user_password: str
    cors_origins: tuple[str, ...]
    static_dir: Path | None


def load_settings(database_url_override: str | None = None) -> Settings:
    _load_dotenv_if_present()

    raw_db_url = database_url_override or os.getenv("DATABASE_URL") or "sqlite:///./docshare.db"
    database_url = normalize_database_url(raw_db_url)

    is_production = os.getenv("APP_ENV", "development").strip().lower() == "production"
    jwt_secret = _load_jwt_secret(is_production=is_production)
    jwt_expire_hours = int(os.getenv("JWT_EXPIRE_HOURS", "24"))
    cookie_secure = _parse_bool(os.getenv("COOKIE_SECURE"), default=is_production)
    demo_user_password = os.getenv("DEMO_USER_PASSWORD") or "DemoPass123"

    raw_origins = os.getenv("CORS_ORIGINS", "http://localhost:5173")
    cors_origins = tuple(origin.strip() for origin in raw_origins.split(",") if origin.strip())

    raw_static_dir = os.getenv("STATIC_DIR")
    if raw_static_dir:
        candidate = Path(raw_static_dir)
        static_dir = candidate if candidate.is_dir() else None
    else:
        default_dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"
        static_dir = default_dist if default_dist.is_dir() else None

    return Settings(
        is_production=is_production,
        database_url=database_url,
        jwt_secret=jwt_secret,
        jwt_expire_hours=jwt_expire_hours,
        cookie_secure=cookie_secure,
        demo_user_password=demo_user_password,
        cors_origins=cors_origins,
        static_dir=static_dir,
    )
