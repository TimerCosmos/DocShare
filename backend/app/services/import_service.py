import csv
import html
import io
from pathlib import Path
import re
import zipfile

from fastapi import HTTPException
import mammoth
import markdown
from sqlalchemy.orm import Session

from app.models import Document, User
from app.schemas import SheetData
from app.services.document_service import create_document
from app.sheet_limits import (
    DEFAULT_SHEET_ROWS,
    MAX_CELL_LENGTH,
    MAX_SHEET_CHARACTERS,
    MAX_SHEET_ROWS,
    SHEET_COLUMNS,
)

MAX_IMPORT_BYTES = 2 * 1024 * 1024  # 2 MB
# A small .docx can unpack to gigabytes, which would use up the server's memory.
MAX_UNPACKED_DOCX_BYTES = 30 * 1024 * 1024
ALLOWED_EXTENSIONS: frozenset[str] = frozenset({".txt", ".md", ".docx", ".csv"})


def _text_to_html(text: str) -> str:
    stripped = text.strip()
    if not stripped:
        return ""
    paragraphs = re.split(r"\r?\n\s*\r?\n", stripped)
    rendered: list[str] = []
    for paragraph in paragraphs:
        escaped_lines = [html.escape(line) for line in paragraph.splitlines()]
        rendered.append(f"<p>{'<br>'.join(escaped_lines)}</p>")
    return "".join(rendered)


def _decode_utf8(data: bytes, label: str) -> str:
    if b"\x00" in data:
        raise HTTPException(
            status_code=400,
            detail=f"Could not read the {label} file. The file appears to be binary or corrupted.",
        )
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Could not read the {label} file. Please upload a valid UTF-8 file.",
        ) from exc


def _csv_to_sheet(text: str) -> SheetData:
    try:
        rows = list(csv.reader(io.StringIO(text, newline="")))
    except csv.Error as exc:
        raise HTTPException(status_code=400, detail="Could not read the .csv file.") from exc

    if len(rows) > MAX_SHEET_ROWS or any(len(row) > SHEET_COLUMNS for row in rows):
        raise HTTPException(
            status_code=400,
            detail=f"Sheets hold up to {MAX_SHEET_ROWS} rows and {SHEET_COLUMNS} columns. "
            "Split the .csv file and try again.",
        )

    cells = {
        f"{chr(ord('A') + column)}{row_number}": value.strip()
        for row_number, row in enumerate(rows, start=1)
        for column, value in enumerate(row)
        if value.strip()
    }
    if (
        any(len(value) > MAX_CELL_LENGTH for value in cells.values())
        or sum(map(len, cells.values())) > MAX_SHEET_CHARACTERS
    ):
        raise HTTPException(
            status_code=400,
            detail="This .csv file holds too much text for a sheet.",
        )
    return SheetData(rows=max(len(rows), DEFAULT_SHEET_ROWS), cells=cells)


def _docx_to_html(data: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            unpacked_size = sum(item.file_size for item in archive.infolist())
        if unpacked_size <= MAX_UNPACKED_DOCX_BYTES:
            return mammoth.convert_to_html(io.BytesIO(data)).value
    except Exception as exc:  # A damaged file can fail in many ways inside the parser.
        raise HTTPException(
            status_code=400,
            detail="Could not read the .docx file. Make sure it is a valid, uncorrupted Word document.",
        ) from exc
    raise HTTPException(status_code=413, detail="This .docx file is too large once unpacked.")


def import_document(
    db: Session,
    owner: User,
    *,
    filename: str | None,
    data: bytes,
) -> Document:
    safe_name = filename or ""
    extension = Path(safe_name).suffix.lower()

    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type. Please upload a .txt, .md, .docx, or .csv file.",
        )

    if len(data) > MAX_IMPORT_BYTES:
        raise HTTPException(
            status_code=413,
            detail="File is too large. Maximum allowed size is 2 MB.",
        )

    title = Path(safe_name).stem
    if extension == ".csv":
        sheet = _csv_to_sheet(_decode_utf8(data, ".csv"))
        return create_document(db, owner, kind="sheet", title=title, sheet_data=sheet)

    if extension == ".txt":
        text = _decode_utf8(data, ".txt")
        raw_html = _text_to_html(text)
    elif extension == ".md":
        text = _decode_utf8(data, ".md")
        raw_html = markdown.markdown(text, extensions=["fenced_code"])
    else:
        raw_html = _docx_to_html(data)

    return create_document(db, owner, title=title, content_html=raw_html)
