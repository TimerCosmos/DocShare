from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.sheet_limits import (
    CELL_NAME,
    DEFAULT_SHEET_ROWS,
    MAX_CELL_LENGTH,
    MAX_SHEET_CHARACTERS,
    MAX_SHEET_ROWS,
)

ShareRole = Literal["viewer", "commenter", "editor", "manager"]
DocumentRole = Literal["owner", "manager", "editor", "commenter", "viewer"]
DocumentKind = Literal["document", "sheet"]
CommentKind = Literal["comment", "suggestion", "note"]
CommentStatus = Literal["open", "resolved", "accepted", "rejected"]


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


class CommentCreateRequest(BaseModel):
    kind: CommentKind = "comment"
    body: str = Field(default="", max_length=2_000)
    parent_id: UUID | None = None
    # The selected text and where it was: a position in a document, a cell name in a sheet.
    quote: str = Field(default="", max_length=2_000)
    anchor: str | None = Field(default=None, max_length=20)
    replacement: str | None = Field(default=None, max_length=2_000)


class CommentUpdateRequest(BaseModel):
    status: CommentStatus


class CommentOut(BaseModel):
    id: UUID
    parent_id: UUID | None
    author_id: int
    author_name: str
    kind: CommentKind
    status: CommentStatus
    body: str
    quote: str
    anchor: str | None
    replacement: str | None
    closed_by_name: str | None
    created_at: datetime


class VersionOut(BaseModel):
    id: UUID
    title: str
    author_name: str
    updated_at: datetime


class VersionDetailOut(VersionOut):
    content_html: str
    sheet_data: SheetData | None


class RestoreRequest(BaseModel):
    version: int = Field(ge=1)


class RestoreResponse(BaseModel):
    version: int


class FontOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str


ClientId = Annotated[str, Field(pattern=r"^[0-9a-f-]{36}$")]


class PresenceRequest(BaseModel):
    position: str | None = Field(default=None, pattern=r"^([0-9]{1,9}|[A-Z][0-9]{1,3})$")


class PresenceOut(BaseModel):
    version: int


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
