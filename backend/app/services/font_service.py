import re
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import DocumentFont, User
from app.services.document_service import get_accessible_document

MAX_FONT_BYTES = 2 * 1024 * 1024
MAX_FONTS_PER_DOCUMENT = 5

# The first bytes decide the type, so a renamed file cannot pass as a font.
_FONT_TYPES: dict[bytes, str] = {
    b"\x00\x01\x00\x00": "font/ttf",
    b"true": "font/ttf",
    b"OTTO": "font/otf",
    b"wOFF": "font/woff",
    b"wOF2": "font/woff2",
}


def _font_name(filename: str | None) -> str:
    """Turn a file name into a name that is safe inside a CSS font-family."""
    stem = (filename or "").replace("\\", "/").rsplit("/", 1)[-1].rsplit(".", 1)[0]
    cleaned = re.sub(r"[^A-Za-z0-9]+", " ", stem).strip()[:60].strip()
    return cleaned if cleaned and cleaned[0].isalpha() else f"Font {cleaned}".strip()


def list_fonts(db: Session, document_id: UUID, user: User) -> list[DocumentFont]:
    document = get_accessible_document(db, document_id, user)
    return list(
        db.scalars(
            select(DocumentFont)
            .where(DocumentFont.document_id == document.id)
            .order_by(DocumentFont.name)
        )
    )


def add_font(
    db: Session,
    document_id: UUID,
    user: User,
    *,
    filename: str | None,
    data: bytes,
) -> DocumentFont:
    document = get_accessible_document(db, document_id, user, permission="edit")

    if len(data) > MAX_FONT_BYTES:
        raise HTTPException(status_code=413, detail="Font files can be up to 2 MB.")
    media_type = _FONT_TYPES.get(data[:4])
    if media_type is None:
        raise HTTPException(
            status_code=400,
            detail="This is not a font file. Please upload a .ttf, .otf, .woff or .woff2 file.",
        )

    name = _font_name(filename)
    names = set(
        db.scalars(select(DocumentFont.name).where(DocumentFont.document_id == document.id))
    )
    if name in names:
        raise HTTPException(status_code=409, detail=f"This document already has {name}.")
    if len(names) >= MAX_FONTS_PER_DOCUMENT:
        raise HTTPException(
            status_code=400,
            detail=f"A document can hold up to {MAX_FONTS_PER_DOCUMENT} uploaded fonts.",
        )

    font = DocumentFont(document_id=document.id, name=name, media_type=media_type, data=data)
    db.add(font)
    db.commit()
    return font


def get_font(db: Session, document_id: UUID, font_id: UUID, user: User) -> DocumentFont:
    document = get_accessible_document(db, document_id, user)
    font = db.scalar(
        select(DocumentFont).where(
            DocumentFont.id == font_id,
            DocumentFont.document_id == document.id,
        )
    )
    if font is None:
        raise HTTPException(status_code=404, detail="Font not found.")
    return font
