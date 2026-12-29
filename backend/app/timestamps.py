from datetime import datetime, timezone


def as_utc(value: datetime) -> datetime:
    """SQLite returns times without a zone; everything is stored in UTC."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)
