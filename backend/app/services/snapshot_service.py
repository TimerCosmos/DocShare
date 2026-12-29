from datetime import datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models import Document, DocumentVersion, User
from app.timestamps import as_utc

# Autosave runs every second or so. One person's edits in this window share a single version.
MERGE_WINDOW = timedelta(minutes=10)
MAX_VERSIONS = 50


def _snapshot(
    document: Document,
    *,
    author_id: int | None,
    now: datetime,
    **changes: object,
) -> DocumentVersion:
    return DocumentVersion(
        document_id=document.id,
        author_id=author_id,
        title=changes.get("title", document.title),
        content_html=changes.get("content_html", document.content_html),
        sheet_data=changes.get("sheet_data", document.sheet_data),
        started_at=now,
        updated_at=now,
    )


def record_version(
    db: Session,
    document: Document,
    *,
    author: User,
    now: datetime,
    changes: dict[str, object],
    always_new: bool = False,
) -> None:
    """Add this save to the history. `document` holds the state before the save.

    The caller commits, so the save and its history entry succeed or fail together.
    """
    content = {
        key: value
        for key, value in changes.items()
        if key in ("title", "content_html", "sheet_data")
    }
    latest = db.scalar(
        select(DocumentVersion)
        .where(DocumentVersion.document_id == document.id)
        .order_by(DocumentVersion.updated_at.desc())
        .limit(1)
    )
    if latest is None:
        # Keep the state from before the first edit, so that it can be restored too.
        latest = _snapshot(document, author_id=document.owner_id, now=document.updated_at)
        db.add(latest)
        always_new = True

    if (
        not always_new
        and latest.author_id == author.id
        and now - as_utc(latest.started_at) < MERGE_WINDOW
    ):
        for key, value in content.items():
            setattr(latest, key, value)
        latest.updated_at = now
    else:
        db.add(_snapshot(document, author_id=author.id, now=now, **content))
    db.flush()

    expired = (
        select(DocumentVersion.id)
        .where(DocumentVersion.document_id == document.id)
        .order_by(DocumentVersion.updated_at.desc())
        .offset(MAX_VERSIONS)
    )
    expired_ids = list(db.scalars(expired))
    if expired_ids:
        db.execute(delete(DocumentVersion).where(DocumentVersion.id.in_(expired_ids)))
