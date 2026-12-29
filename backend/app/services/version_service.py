from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models import Document, DocumentVersion, User
from app.schemas import DocumentRole, SheetData
from app.services.document_service import get_accessible_document, update_document


def list_versions(db: Session, document_id: UUID, user: User) -> list[DocumentVersion]:
    document = get_accessible_document(db, document_id, user)
    return list(
        db.scalars(
            select(DocumentVersion)
            .options(joinedload(DocumentVersion.author))
            .where(DocumentVersion.document_id == document.id)
            .order_by(DocumentVersion.updated_at.desc())
        )
    )


def get_version(db: Session, document_id: UUID, version_id: UUID, user: User) -> DocumentVersion:
    document = get_accessible_document(db, document_id, user)
    version = db.scalar(
        select(DocumentVersion)
        .options(joinedload(DocumentVersion.author))
        .where(
            DocumentVersion.id == version_id,
            DocumentVersion.document_id == document.id,
        )
    )
    if version is None:
        raise HTTPException(status_code=404, detail="Version not found.")
    return version


def restore_version(
    db: Session,
    document_id: UUID,
    version_id: UUID,
    user: User,
    *,
    current_version: int,
) -> tuple[Document, DocumentRole]:
    """Save an old version as the newest one, so that the restore can be undone as well."""
    get_accessible_document(db, document_id, user, permission="edit")
    old = get_version(db, document_id, version_id, user)
    sheet_data = SheetData.model_validate(old.sheet_data) if old.sheet_data else None
    return update_document(
        db,
        document_id,
        user,
        version=current_version,
        title=old.title,
        content_html=None if sheet_data else old.content_html,
        sheet_data=sheet_data,
        title_provided=True,
        content_provided=sheet_data is None,
        always_new_version=True,
    )
