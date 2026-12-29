from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.dependencies import get_current_user, get_db, get_notification_hub
from app.models import Comment, User
from app.schemas import CommentCreateRequest, CommentOut, CommentUpdateRequest
from app.services import comment_service
from app.services.notification_hub import NotificationHub
from app.timestamps import as_utc

router = APIRouter(prefix="/documents/{document_id}/comments", tags=["comments"])


def _to_comment_out(comment: Comment) -> CommentOut:
    return CommentOut(
        id=comment.id,
        parent_id=comment.parent_id,
        author_id=comment.author_id,
        author_name=comment.author.name,
        kind=comment.kind,
        status=comment.status,
        body=comment.body,
        quote=comment.quote,
        anchor=comment.anchor,
        replacement=comment.replacement,
        closed_by_name=comment.closed_by.name if comment.closed_by else None,
        created_at=as_utc(comment.created_at),
    )


@router.get("", response_model=list[CommentOut])
def list_comments(
    document_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[CommentOut]:
    comments = comment_service.list_comments(db, document_id, current_user)
    return [_to_comment_out(comment) for comment in comments]


@router.post("", response_model=CommentOut, status_code=status.HTTP_201_CREATED)
def add_comment(
    document_id: UUID,
    payload: CommentCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    hub: NotificationHub = Depends(get_notification_hub),
) -> CommentOut:
    comment = comment_service.add_comment(db, document_id, current_user, payload, hub=hub)
    return _to_comment_out(comment)


@router.patch("/{comment_id}", response_model=CommentOut)
def set_comment_status(
    document_id: UUID,
    comment_id: UUID,
    payload: CommentUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    hub: NotificationHub = Depends(get_notification_hub),
) -> CommentOut:
    comment = comment_service.set_status(
        db, document_id, comment_id, current_user, payload.status, hub=hub
    )
    return _to_comment_out(comment)


@router.delete("/{comment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_comment(
    document_id: UUID,
    comment_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    hub: NotificationHub = Depends(get_notification_hub),
) -> Response:
    comment_service.delete_comment(db, document_id, comment_id, current_user, hub=hub)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
