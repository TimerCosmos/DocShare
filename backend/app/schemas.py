from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

ShareRole = Literal["viewer", "editor", "manager"]
DocumentRole = Literal["owner", "manager", "editor", "viewer"]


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
    title: str
    owner_id: int
    owner_name: str
    owner_email: str
    current_user_role: DocumentRole
    preview_html: str
    version: int
    created_at: datetime
    updated_at: datetime


class DocumentDetailOut(DocumentSummaryOut):
    content_html: str


class DocumentListResponse(BaseModel):
    owned: list[DocumentSummaryOut]
    shared: list[DocumentSummaryOut]


class DocumentCreateRequest(BaseModel):
    title: str | None = None
    content_html: str | None = None


class DocumentUpdateRequest(BaseModel):
    title: str | None = None
    content_html: str | None = None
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
