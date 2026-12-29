from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.models import Comment, Document, User
from app.schemas import CommentCreateRequest, CommentStatus
from app.services.document_service import (
    RequiredPermission,
    get_accessible_document,
    get_accessible_document_with_role,
)
from app.services.notification_hub import NotificationHub
from app.services.notification_service import create_notification

MAX_COMMENTS_PER_DOCUMENT = 1_000


def list_comments(db: Session, document_id: UUID, user: User) -> list[Comment]:
    """Everything on the document, oldest first. Notes are only ever returned to their author."""
    document = get_accessible_document(db, document_id, user)
    return list(
        db.scalars(
            select(Comment)
            .options(joinedload(Comment.author), joinedload(Comment.closed_by))
            .where(
                Comment.document_id == document.id,
                or_(Comment.kind != "note", Comment.author_id == user.id),
            )
            .order_by(Comment.created_at)
            .limit(MAX_COMMENTS_PER_DOCUMENT)
        )
    )


def _get_comment(db: Session, document: Document, comment_id: UUID, user: User) -> Comment:
    comment = db.scalar(
        select(Comment)
        .options(joinedload(Comment.author), joinedload(Comment.closed_by))
        .where(Comment.id == comment_id, Comment.document_id == document.id)
    )
    if comment is None or (comment.kind == "note" and comment.author_id != user.id):
        raise HTTPException(status_code=404, detail="Comment not found.")
    return comment


def add_comment(
    db: Session,
    document_id: UUID,
    user: User,
    payload: CommentCreateRequest,
    *,
    hub: NotificationHub | None = None,
) -> Comment:
    # A private note changes nothing for others, so anyone who can read may write one.
    permission: RequiredPermission = "read" if payload.kind == "note" else "comment"
    document = get_accessible_document(db, document_id, user, permission=permission)

    body = payload.body.strip()
    if payload.kind == "suggestion":
        if not payload.quote:
            raise HTTPException(status_code=400, detail="Select the text you want to change.")
        if payload.replacement is None or payload.replacement == payload.quote:
            raise HTTPException(status_code=400, detail="Your suggestion does not change anything.")
    elif not body:
        raise HTTPException(status_code=400, detail="Write something first.")

    parent: Comment | None = None
    if payload.parent_id is not None:
        parent = _get_comment(db, document, payload.parent_id, user)
        if payload.kind != "comment" or parent.parent_id is not None or parent.kind == "note":
            raise HTTPException(status_code=400, detail="You cannot reply to this.")

    comment = Comment(
        document_id=document.id,
        author_id=user.id,
        parent_id=parent.id if parent else None,
        kind=payload.kind,
        body=body,
        quote="" if parent else payload.quote,
        anchor=None if parent else payload.anchor,
        replacement=payload.replacement if payload.kind == "suggestion" else None,
    )
    db.add(comment)
    db.commit()

    if payload.kind != "note":
        _notify(db, document, comment, parent, user, hub)
    _announce(document, comment, hub)
    return _get_comment(db, document, comment.id, user)


def _announce(document: Document, comment: Comment, hub: NotificationHub | None) -> None:
    """Have every open copy of the document reload its comments."""
    if hub is None:
        return
    if comment.kind == "note":
        user_ids = {comment.author_id}
    else:
        user_ids = {document.owner_id, *(share.user_id for share in document.shares)}
    for user_id in user_ids:
        hub.publish(user_id, {"document_id": str(document.id)}, event="comments_changed")


def _notify(
    db: Session,
    document: Document,
    comment: Comment,
    parent: Comment | None,
    actor: User,
    hub: NotificationHub | None,
) -> None:
    """Tell the owner and, for a reply, everyone in the thread who can still open the document."""
    recipient_ids = {document.owner_id}
    if parent is not None:
        recipient_ids.add(parent.author_id)
        recipient_ids.update(
            db.scalars(select(Comment.author_id).where(Comment.parent_id == parent.id))
        )
    recipient_ids.discard(actor.id)
    with_access = {document.owner_id, *(share.user_id for share in document.shares)}

    if parent is not None:
        action = "replied to a comment on"
    elif comment.kind == "suggestion":
        action = "suggested a change to"
    else:
        action = "commented on"
    for recipient in db.scalars(select(User).where(User.id.in_(recipient_ids & with_access))).all():
        create_notification(
            db,
            recipient=recipient,
            actor=actor,
            document=document,
            notification_type="comment_added",
            message=f'{actor.name} {action} "{document.title}".',
            hub=hub,
        )


def set_status(
    db: Session,
    document_id: UUID,
    comment_id: UUID,
    user: User,
    status: CommentStatus,
    *,
    hub: NotificationHub | None = None,
) -> Comment:
    document = get_accessible_document(db, document_id, user)
    comment = _get_comment(db, document, comment_id, user)
    if comment.parent_id is not None:
        raise HTTPException(status_code=400, detail="Only a whole thread can be closed.")

    if comment.kind == "suggestion":
        allowed = ("accepted", "rejected")
        required: RequiredPermission = "edit"
    else:
        allowed = ("open", "resolved")
        required = "read" if comment.kind == "note" else "comment"
    if status not in allowed:
        raise HTTPException(status_code=400, detail="That status does not fit this comment.")
    get_accessible_document(db, document_id, user, permission=required)
    if comment.kind == "suggestion" and comment.status != "open":
        raise HTTPException(status_code=409, detail=f"This suggestion was already {comment.status}.")

    comment.status = status
    comment.closed_by = None if status == "open" else user
    db.commit()
    _announce(document, comment, hub)
    return _get_comment(db, document, comment.id, user)


def delete_comment(
    db: Session,
    document_id: UUID,
    comment_id: UUID,
    user: User,
    *,
    hub: NotificationHub | None = None,
) -> None:
    document, role = get_accessible_document_with_role(db, document_id, user)
    comment = _get_comment(db, document, comment_id, user)
    if comment.author_id != user.id and role != "owner":
        raise HTTPException(status_code=403, detail="You can only delete your own comments.")
    db.delete(comment)
    db.commit()
    _announce(document, comment, hub)
