from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.dependencies import get_current_user, get_db, get_presence_board
from app.models import DocumentVersion, User
from app.schemas import RestoreRequest, RestoreResponse, VersionDetailOut, VersionOut
from app.services import version_service
from app.services.presence_service import PresenceBoard
from app.timestamps import as_utc

router = APIRouter(prefix="/documents/{document_id}/versions", tags=["versions"])


def _author_name(version: DocumentVersion) -> str:
    return version.author.name if version.author else "Former user"


@router.get("", response_model=list[VersionOut])
def list_versions(
    document_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[VersionOut]:
    return [
        VersionOut(
            id=version.id,
            title=version.title,
            author_name=_author_name(version),
            updated_at=as_utc(version.updated_at),
        )
        for version in version_service.list_versions(db, document_id, current_user)
    ]


@router.get("/{version_id}", response_model=VersionDetailOut)
def get_version(
    document_id: UUID,
    version_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> VersionDetailOut:
    version = version_service.get_version(db, document_id, version_id, current_user)
    return VersionDetailOut(
        id=version.id,
        title=version.title,
        author_name=_author_name(version),
        updated_at=as_utc(version.updated_at),
        content_html=version.content_html,
        sheet_data=version.sheet_data,
    )


@router.post("/{version_id}/restore", response_model=RestoreResponse)
def restore_version(
    document_id: UUID,
    version_id: UUID,
    payload: RestoreRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    board: PresenceBoard = Depends(get_presence_board),
) -> RestoreResponse:
    document, _ = version_service.restore_version(
        db,
        document_id,
        version_id,
        current_user,
        current_version=payload.version,
    )
    board.announce_save(document.id, document.version)
    return RestoreResponse(version=document.version)
