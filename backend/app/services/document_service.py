from typing import Literal, get_args
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.orm import Session, joinedload

from app.models import Document, DocumentShare, User, utc_now
from app.schemas import DocumentKind, DocumentRole, ShareRole, SheetData
from app.services.sanitization import normalize_title, sanitize_html
from app.services.snapshot_service import record_version

MAX_CONTENT_LENGTH = 4_000_000

RequiredPermission = Literal["read", "comment", "edit", "manage_shares", "delete"]

_ROLE_PERMISSIONS: dict[DocumentRole, frozenset[RequiredPermission]] = {
    "owner": frozenset({"read", "comment", "edit", "manage_shares", "delete"}),
    "manager": frozenset({"read", "comment", "edit", "manage_shares"}),
    "editor": frozenset({"read", "comment", "edit"}),
    "commenter": frozenset({"read", "comment"}),
    "viewer": frozenset({"read"}),
}

_FORBIDDEN_MESSAGES: dict[RequiredPermission, str] = {
    "read": "You do not have permission to view this document.",
    "comment": "You need comment access to do that.",
    "edit": "You need edit access to change this document.",
    "manage_shares": "Only the document owner or a manager can manage sharing.",
    "delete": "Only the document owner can delete this document.",
}


def as_share_role(value: str) -> ShareRole:
    """Read a stored role. An unknown value gets the least access."""
    return value if value in get_args(ShareRole) else "viewer"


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
        role = as_share_role(share.role)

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
        (doc, as_share_role(role)) for doc, role in shared_rows
    ]
    return owned, shared


def _check_content_matches_kind(
    kind: str,
    *,
    content_html: str | None,
    sheet_data: SheetData | None,
) -> None:
    if kind == "sheet" and content_html is not None:
        raise HTTPException(status_code=400, detail="A sheet cannot hold document text.")
    if kind != "sheet" and sheet_data is not None:
        raise HTTPException(status_code=400, detail="A document cannot hold sheet cells.")


def _clean_content(content_html: str | None) -> str:
    if content_html and len(content_html) > MAX_CONTENT_LENGTH:
        raise HTTPException(status_code=413, detail="This document is too long to save.")
    return sanitize_html(content_html)


def create_document(
    db: Session,
    owner: User,
    *,
    kind: DocumentKind = "document",
    title: str | None = None,
    content_html: str | None = None,
    sheet_data: SheetData | None = None,
) -> Document:
    _check_content_matches_kind(kind, content_html=content_html, sheet_data=sheet_data)
    if kind == "sheet" and sheet_data is None:
        sheet_data = SheetData()
    now = utc_now()
    document = Document(
        owner_id=owner.id,
        kind=kind,
        title=normalize_title(title, kind),
        content_html=_clean_content(content_html),
        sheet_data=sheet_data.model_dump() if sheet_data else None,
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
    sheet_data: SheetData | None = None,
    title_provided: bool = False,
    content_provided: bool = False,
    always_new_version: bool = False,
) -> tuple[Document, DocumentRole]:
    document, role = get_accessible_document_with_role(
        db,
        document_id,
        user,
        permission="edit",
    )
    _check_content_matches_kind(document.kind, content_html=content_html, sheet_data=sheet_data)

    now = utc_now()
    values: dict[str, object] = {
        "version": Document.version + 1,
        "updated_at": now,
    }
    if title_provided:
        values["title"] = normalize_title(title, document.kind)
    if sheet_data is not None:
        values["sheet_data"] = sheet_data.model_dump()
    if content_provided:
        values["content_html"] = _clean_content(content_html)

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

    record_version(
        db,
        document,
        author=user,
        now=now,
        changes=values,
        always_new=always_new_version,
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
