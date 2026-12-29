from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.dependencies import get_current_user, get_db, get_notification_hub, get_presence_board
from app.models import DocumentShare, User
from app.schemas import ShareCreateRequest, ShareOut, ShareUpdateRequest
from app.services import share_service
from app.services.document_service import as_share_role
from app.services.notification_hub import NotificationHub
from app.services.presence_service import PresenceBoard

router = APIRouter(prefix="/documents/{document_id}/shares", tags=["shares"])


def _to_share_out(share: DocumentShare) -> ShareOut:
    return ShareOut(
        user_id=share.user_id,
        email=share.user.email,
        name=share.user.name,
        role=as_share_role(share.role),
    )


@router.get("", response_model=list[ShareOut])
def list_shares(
    document_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[ShareOut]:
    shares = share_service.list_shares(db, document_id, current_user)
    return [_to_share_out(share) for share in shares]


@router.post("", response_model=ShareOut, status_code=status.HTTP_201_CREATED)
def add_share(
    document_id: UUID,
    payload: ShareCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    hub: NotificationHub = Depends(get_notification_hub),
) -> ShareOut:
    share = share_service.add_share(
        db,
        document_id,
        current_user,
        email=payload.email,
        role=payload.role,
        hub=hub,
    )
    return _to_share_out(share)


@router.patch("/{user_id}", response_model=ShareOut)
def update_share_role(
    document_id: UUID,
    user_id: int,
    payload: ShareUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    hub: NotificationHub = Depends(get_notification_hub),
) -> ShareOut:
    share = share_service.update_share_role(
        db,
        document_id,
        current_user,
        target_user_id=user_id,
        role=payload.role,
        hub=hub,
    )
    return _to_share_out(share)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_share(
    document_id: UUID,
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    board: PresenceBoard = Depends(get_presence_board),
) -> Response:
    share_service.remove_share(db, document_id, current_user, user_id)
    board.remove_user(document_id, user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
