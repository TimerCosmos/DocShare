from uuid import UUID

from fastapi import APIRouter, Body, Depends, File, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.dependencies import get_current_user, get_db, get_presence_board
from app.models import Document, User
from app.schemas import (
    DocumentCreateRequest,
    DocumentDetailOut,
    DocumentListResponse,
    DocumentRole,
    DocumentSummaryOut,
    DocumentUpdateRequest,
)
from app.services import document_service, import_service
from app.services.presence_service import PresenceBoard
from app.services.sanitization import make_preview_html
from app.timestamps import as_utc

router = APIRouter(prefix="/documents", tags=["documents"])


def _to_summary(doc: Document, role: DocumentRole) -> DocumentSummaryOut:
    return DocumentSummaryOut(
        id=doc.id,
        kind=doc.kind,
        title=doc.title,
        owner_id=doc.owner_id,
        owner_name=doc.owner.name,
        owner_email=doc.owner.email,
        current_user_role=role,
        preview_html=make_preview_html(doc.content_html),
        sheet_data=doc.sheet_data,
        version=doc.version,
        created_at=as_utc(doc.created_at),
        updated_at=as_utc(doc.updated_at),
    )


def _to_detail(doc: Document, role: DocumentRole) -> DocumentDetailOut:
    return DocumentDetailOut(
        id=doc.id,
        kind=doc.kind,
        title=doc.title,
        content_html=doc.content_html,
        owner_id=doc.owner_id,
        owner_name=doc.owner.name,
        owner_email=doc.owner.email,
        current_user_role=role,
        preview_html=make_preview_html(doc.content_html),
        sheet_data=doc.sheet_data,
        version=doc.version,
        created_at=as_utc(doc.created_at),
        updated_at=as_utc(doc.updated_at),
    )


@router.get("", response_model=DocumentListResponse)
def list_documents(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> DocumentListResponse:
    owned, shared = document_service.list_documents(db, current_user)
    return DocumentListResponse(
        owned=[_to_summary(doc, role) for doc, role in owned],
        shared=[_to_summary(doc, role) for doc, role in shared],
    )


@router.post("", response_model=DocumentDetailOut, status_code=status.HTTP_201_CREATED)
def create_document(
    payload: DocumentCreateRequest | None = Body(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> DocumentDetailOut:
    body = payload or DocumentCreateRequest()
    doc = document_service.create_document(
        db,
        current_user,
        kind=body.kind,
        title=body.title,
        content_html=body.content_html,
        sheet_data=body.sheet_data,
    )
    return _to_detail(doc, "owner")


@router.post("/import", response_model=DocumentDetailOut, status_code=status.HTTP_201_CREATED)
async def import_document_file(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> DocumentDetailOut:
    data = await file.read(import_service.MAX_IMPORT_BYTES + 1)
    doc = import_service.import_document(
        db,
        current_user,
        filename=file.filename,
        data=data,
    )
    return _to_detail(doc, "owner")


@router.get("/{document_id}", response_model=DocumentDetailOut)
def get_document(
    document_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> DocumentDetailOut:
    doc, role = document_service.get_accessible_document_with_role(
        db,
        document_id,
        current_user,
        permission="read",
    )
    return _to_detail(doc, role)


@router.patch("/{document_id}", response_model=DocumentDetailOut)
def update_document(
    document_id: UUID,
    payload: DocumentUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    board: PresenceBoard = Depends(get_presence_board),
) -> DocumentDetailOut:
    fields = payload.model_fields_set
    doc, role = document_service.update_document(
        db,
        document_id,
        current_user,
        version=payload.version,
        title=payload.title,
        content_html=payload.content_html,
        sheet_data=payload.sheet_data,
        title_provided="title" in fields,
        content_provided="content_html" in fields,
    )
    board.announce_save(doc.id, doc.version)
    return _to_detail(doc, role)


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(
    document_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    document_service.delete_document(db, document_id, current_user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
