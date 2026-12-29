from uuid import UUID

from fastapi import APIRouter, Depends, File, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.dependencies import get_current_user, get_db
from app.models import User
from app.schemas import FontOut
from app.services import font_service

router = APIRouter(prefix="/documents/{document_id}/fonts", tags=["fonts"])


@router.get("", response_model=list[FontOut])
def list_fonts(
    document_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[FontOut]:
    fonts = font_service.list_fonts(db, document_id, current_user)
    return [FontOut.model_validate(font) for font in fonts]


@router.post("", response_model=FontOut, status_code=status.HTTP_201_CREATED)
def add_font(
    document_id: UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> FontOut:
    font = font_service.add_font(
        db,
        document_id,
        current_user,
        filename=file.filename,
        data=file.file.read(font_service.MAX_FONT_BYTES + 1),
    )
    return FontOut.model_validate(font)


@router.get("/{font_id}")
def get_font_file(
    document_id: UUID,
    font_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    font = font_service.get_font(db, document_id, font_id, current_user)
    return Response(
        content=font.data,
        media_type=font.media_type,
        headers={
            "Cache-Control": "private, max-age=86400, immutable",
            "X-Content-Type-Options": "nosniff",
        },
    )
