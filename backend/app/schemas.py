from datetime import datetime
from typing import Literal, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.sheet_limits import (
    CELL_NAME,
    DEFAULT_SHEET_ROWS,
    MAX_CELL_LENGTH,
    MAX_SHEET_CHARACTERS,
    MAX_SHEET_ROWS,
)

ShareRole = Literal["viewer", "editor", "manager"]
DocumentRole = Literal["owner", "manager", "editor", "viewer"]
DocumentKind = Literal["document", "sheet"]


class SheetData(BaseModel):
    """Only filled cells are stored, keyed by name (A1 to Z500) and holding the text as typed."""

    rows: int = Field(default=DEFAULT_SHEET_ROWS, ge=1, le=MAX_SHEET_ROWS)
    cells: dict[str, str] = Field(default_factory=dict)

    @model_validator(mode="after")
    def check_cells(self) -> Self:
        for name, value in self.cells.items():
            match = CELL_NAME.fullmatch(name)
            if match is None or int(match.group(1)) > self.rows:
                raise ValueError(f"{name[:20]} is outside the sheet.")
            if len(value) > MAX_CELL_LENGTH:
                raise ValueError(f"{name} is longer than {MAX_CELL_LENGTH:,} characters.")
        if sum(map(len, self.cells.values())) > MAX_SHEET_CHARACTERS:
            raise ValueError("This sheet holds too much text.")
        return self


class HealthResponse(BaseModel):
    status: str
    database: str


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    name: str


class RegisterRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(min_length=1, max_length=255)
    password: str = Field(min_length=1, max_length=128)


class AuthSessionResponse(BaseModel):
    user: UserOut
    csrf_token: str


class DocumentSummaryOut(BaseModel):
    id: UUID
    kind: DocumentKind
    title: str
    owner_id: int
    owner_name: str
    owner_email: str
    current_user_role: DocumentRole
    preview_html: str
    sheet_data: SheetData | None
    version: int
    created_at: datetime
    updated_at: datetime


class DocumentDetailOut(DocumentSummaryOut):
    content_html: str


class DocumentListResponse(BaseModel):
    owned: list[DocumentSummaryOut]
    shared: list[DocumentSummaryOut]


class DocumentCreateRequest(BaseModel):
    kind: DocumentKind = "document"
    title: str | None = None
    content_html: str | None = None
    sheet_data: SheetData | None = None


class DocumentUpdateRequest(BaseModel):
    title: str | None = None
    content_html: str | None = None
    sheet_data: SheetData | None = None
    version: int = Field(ge=1)


class ShareCreateRequest(BaseModel):
    email: str = Field(min_length=1)
    role: ShareRole = "viewer"


class ShareUpdateRequest(BaseModel):
    role: ShareRole


class ShareOut(BaseModel):
    user_id: int
    email: str
    name: str
    role: ShareRole


class FontOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str


class NotificationOut(BaseModel):
    id: UUID
    type: str
    document_id: UUID | None
    document_title: str
    actor_name: str | None
    message: str
    is_read: bool
    created_at: datetime


class NotificationListResponse(BaseModel):
    unread_count: int
    items: list[NotificationOut]
