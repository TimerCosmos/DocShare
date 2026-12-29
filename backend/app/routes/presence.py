from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.dependencies import get_current_user, get_db, get_presence_board
from app.models import User
from app.schemas import ClientId, PresenceOut, PresenceRequest
from app.services.document_service import get_accessible_document
from app.services.presence_service import OpenTab, PresenceBoard

router = APIRouter(prefix="/documents/{document_id}/presence", tags=["presence"])


@router.put("/{client_id}", response_model=PresenceOut)
def report_presence(
    document_id: UUID,
    client_id: ClientId,
    payload: PresenceRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    board: PresenceBoard = Depends(get_presence_board),
) -> PresenceOut:
    document = get_accessible_document(db, document_id, current_user)
    board.place(
        client_id,
        OpenTab(
            document_id=document.id,
            user_id=current_user.id,
            name=current_user.name,
            position=payload.position,
        ),
    )
    # A tab that was offline learns here that it missed a save.
    return PresenceOut(version=document.version)


@router.delete("/{client_id}", status_code=status.HTTP_204_NO_CONTENT)
def leave_document(
    document_id: UUID,
    client_id: ClientId,
    current_user: User = Depends(get_current_user),
    board: PresenceBoard = Depends(get_presence_board),
) -> Response:
    board.leave(current_user.id, client_id, document_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
