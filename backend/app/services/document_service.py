from typing import Literal
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.orm import Session, joinedload

from app.models import Document, DocumentShare, User, utc_now
from app.schemas import DocumentRole
from app.services.sanitization import normalize_title, sanitize_html

RequiredPermission = Literal["read", "edit", "manage_shares", "delete"]

_ROLE_PERMISSIONS: dict[DocumentRole, frozenset[RequiredPermission]] = {
    "owner": frozenset({"read", "edit", "manage_shares", "delete"}),
    "manager": frozenset({"read", "edit", "manage_shares"}),
    "editor": frozenset({"read", "edit"}),
    "viewer": frozenset({"read"}),
}

_FORBIDDEN_MESSAGES: dict[RequiredPermission, str] = {
    "read": "You do not have permission to view this document.",
    "edit": "You only have view access to this document.",
    "manage_shares": "Only the document owner or a manager can manage sharing.",
    "delete": "Only the document owner can delete this document.",
}


def get_accessible_document_with_role(
    db: Session,
    document_id: UUID,
    user: User,
    *,
    permission: RequiredPermission = "read",
) -> tuple[Document, DocumentRole]:
    """Single shared access control helper used by every document and share route."""
    document = db.scalar(
        select(Document)
        .options(joinedload(Document.owner))
        .where(Document.id == document_id)
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found.")

    role: DocumentRole
    if document.owner_id == user.id:
        role = "owner"
    else:
        share = db.scalar(
            select(DocumentShare).where(
                DocumentShare.document_id == document.id,
                DocumentShare.user_id == user.id,
            )
        )
        if share is None:
            raise HTTPException(status_code=404, detail="Document not found.")
        role = share.role if share.role in ("viewer", "editor", "manager") else "viewer"

    if permission not in _ROLE_PERMISSIONS[role]:
        raise HTTPException(status_code=403, detail=_FORBIDDEN_MESSAGES[permission])

    return document, role


def get_accessible_document(
    db: Session,
    document_id: UUID,
    user: User,
    *,
    permission: RequiredPermission = "read",
) -> Document:
    document, _ = get_accessible_document_with_role(
        db,
        document_id,
        user,
        permission=permission,
    )
    return document


def list_documents(
    db: Session,
    user: User,
) -> tuple[list[tuple[Document, DocumentRole]], list[tuple[Document, DocumentRole]]]:
    owned_docs = list(
        db.scalars(
            select(Document)
            .options(joinedload(Document.owner))
            .where(Document.owner_id == user.id)
            .order_by(Document.updated_at.desc(), Document.created_at.desc())
        ).all()
    )
    shared_rows = list(
        db.execute(
            select(Document, DocumentShare.role)
            .options(joinedload(Document.owner))
            .join(DocumentShare, DocumentShare.document_id == Document.id)
            .where(DocumentShare.user_id == user.id)
            .order_by(Document.updated_at.desc(), Document.created_at.desc())
        ).all()
    )

    owned: list[tuple[Document, DocumentRole]] = [(doc, "owner") for doc in owned_docs]
    shared: list[tuple[Document, DocumentRole]] = [
        (doc, role if role in ("viewer", "editor", "manager") else "viewer")
        for doc, role in shared_rows
    ]
    return owned, shared


def create_document(
    db: Session,
    owner: User,
    *,
    title: str | None = None,
    content_html: str | None = None,
) -> Document:
    now = utc_now()
    document = Document(
        owner_id=owner.id,
        title=normalize_title(title),
        content_html=sanitize_html(content_html),
        version=1,
        created_at=now,
        updated_at=now,
    )
    db.add(document)
    db.commit()

    created = db.scalar(
        select(Document)
        .options(joinedload(Document.owner))
        .where(Document.id == document.id)
    )
    assert created is not None
    return created


def update_document(
    db: Session,
    document_id: UUID,
    user: User,
    *,
    version: int,
    title: str | None = None,
    content_html: str | None = None,
    title_provided: bool = False,
    content_provided: bool = False,
) -> tuple[Document, DocumentRole]:
    document, role = get_accessible_document_with_role(
        db,
        document_id,
        user,
        permission="edit",
    )

    values: dict[str, object] = {
        "version": Document.version + 1,
        "updated_at": utc_now(),
    }
    if title_provided:
        values["title"] = normalize_title(title)
    if content_provided:
        values["content_html"] = sanitize_html(content_html)

    stmt = (
        update(Document)
        .where(Document.id == document.id, Document.version == version)
        .values(**values)
        .execution_options(synchronize_session=False)
    )
    result = db.execute(stmt)
    if result.rowcount == 0:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="This document changed elsewhere.",
        )

    db.commit()
    db.expire_all()

    updated = db.scalar(
        select(Document)
        .options(joinedload(Document.owner))
        .where(Document.id == document.id)
    )
    assert updated is not None
    return updated, role


def delete_document(db: Session, document_id: UUID, user: User) -> None:
    document = get_accessible_document(db, document_id, user, permission="delete")
    db.delete(document)
    db.commit()
