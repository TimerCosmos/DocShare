from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.models import DocumentShare, User
from app.schemas import ShareRole
from app.services.document_service import get_accessible_document
from app.services.notification_hub import NotificationHub
from app.services.notification_service import create_share_notification


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def search_collaborators(
    db: Session,
    current_user: User,
    *,
    query: str,
    document_id: UUID | None = None,
    limit: int = 8,
) -> list[User]:
    cleaned = query.strip()
    if len(cleaned) < 2:
        return []

    excluded_user_ids: set[int] = {current_user.id}

    if document_id is not None:
        doc = get_accessible_document(
            db,
            document_id,
            current_user,
            permission="manage_shares",
        )
        excluded_user_ids.add(doc.owner_id)
        shared_ids = db.scalars(
            select(DocumentShare.user_id).where(DocumentShare.document_id == doc.id)
        ).all()
        excluded_user_ids.update(shared_ids)

    pattern = f"%{_escape_like(cleaned.lower())}%"
    stmt = (
        select(User)
        .where(
            User.id.notin_(excluded_user_ids),
            or_(
                func.lower(User.email).like(pattern, escape="\\"),
                func.lower(User.name).like(pattern, escape="\\"),
            ),
        )
        .order_by(User.name.asc(), User.email.asc())
        .limit(limit)
    )
    return list(db.scalars(stmt).all())


def list_shares(db: Session, document_id: UUID, user: User) -> list[DocumentShare]:
    document = get_accessible_document(db, document_id, user, permission="manage_shares")
    return list(
        db.scalars(
            select(DocumentShare)
            .options(joinedload(DocumentShare.user))
            .join(User, User.id == DocumentShare.user_id)
            .where(DocumentShare.document_id == document.id)
            .order_by(User.name.asc(), User.email.asc())
        ).all()
    )


def add_share(
    db: Session,
    document_id: UUID,
    actor: User,
    *,
    email: str,
    role: ShareRole = "viewer",
    hub: NotificationHub | None = None,
) -> DocumentShare:
    document = get_accessible_document(db, document_id, actor, permission="manage_shares")

    normalized_email = email.strip().lower()
    if not normalized_email:
        raise HTTPException(status_code=400, detail="Please enter an email address.")

    target_user = db.scalar(select(User).where(func.lower(User.email) == normalized_email))
    if target_user is None:
        raise HTTPException(
            status_code=404,
            detail="No user found with that email address.",
        )

    if target_user.id == actor.id:
        raise HTTPException(
            status_code=400,
            detail="You cannot share a document with yourself.",
        )

    if target_user.id == document.owner_id:
        raise HTTPException(
            status_code=400,
            detail="This user is already the owner of the document.",
        )

    existing = db.scalar(
        select(DocumentShare).where(
            DocumentShare.document_id == document.id,
            DocumentShare.user_id == target_user.id,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=409,
            detail="This document is already shared with that user.",
        )

    share = DocumentShare(
        document_id=document.id,
        user_id=target_user.id,
        role=role,
    )
    db.add(share)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="This document is already shared with that user.",
        ) from exc

    create_share_notification(
        db,
        recipient=target_user,
        actor=actor,
        document=document,
        role=role,
        notification_type="document_shared",
        hub=hub,
    )

    created = db.scalar(
        select(DocumentShare)
        .options(joinedload(DocumentShare.user))
        .where(
            DocumentShare.document_id == document.id,
            DocumentShare.user_id == target_user.id,
        )
    )
    assert created is not None
    return created


def update_share_role(
    db: Session,
    document_id: UUID,
    actor: User,
    *,
    target_user_id: int,
    role: ShareRole,
    hub: NotificationHub | None = None,
) -> DocumentShare:
    document = get_accessible_document(db, document_id, actor, permission="manage_shares")

    if target_user_id == actor.id:
        raise HTTPException(
            status_code=400,
            detail="You cannot change your own access level.",
        )

    share = db.scalar(
        select(DocumentShare)
        .options(joinedload(DocumentShare.user))
        .where(
            DocumentShare.document_id == document.id,
            DocumentShare.user_id == target_user_id,
        )
    )
    if share is None:
        raise HTTPException(status_code=404, detail="Share not found.")

    previous_role = share.role
    share.role = role
    db.add(share)
    db.commit()

    if previous_role != role and share.user is not None:
        create_share_notification(
            db,
            recipient=share.user,
            actor=actor,
            document=document,
            role=role,
            notification_type="role_updated",
            hub=hub,
        )

    updated = db.scalar(
        select(DocumentShare)
        .options(joinedload(DocumentShare.user))
        .where(
            DocumentShare.document_id == document.id,
            DocumentShare.user_id == target_user_id,
        )
    )
    assert updated is not None
    return updated


def remove_share(
    db: Session,
    document_id: UUID,
    actor: User,
    target_user_id: int,
) -> None:
    document = get_accessible_document(db, document_id, actor, permission="manage_shares")

    if target_user_id == actor.id:
        raise HTTPException(
            status_code=400,
            detail="You cannot remove your own access.",
        )

    share = db.scalar(
        select(DocumentShare).where(
            DocumentShare.document_id == document.id,
            DocumentShare.user_id == target_user_id,
        )
    )
    if share is None:
        raise HTTPException(status_code=404, detail="Share not found.")

    db.delete(share)
    db.commit()
