from sqlalchemy import Engine, func, inspect, select, text
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import Document, DocumentShare, User, utc_now
from app.services.demo_data import add_demo_files
from app.services.password_service import hash_password
from app.services.sanitization import sanitize_html

DEMO_USERS: tuple[tuple[str, str], ...] = (
    ("alice@demo.test", "Alice"),
    ("bob@demo.test", "Bob"),
    ("carol@demo.test", "Carol"),
)

WELCOME_TITLE = "Welcome to DocShare"
WELCOME_HTML = (
    "<h1>Welcome to DocShare</h1>"
    "<p>This document is owned by <strong>Alice</strong> and shared with <strong>Bob</strong>.</p>"
    "<p>Use the toolbar above to format text with headings, <em>italics</em>, <u>underline</u>, and lists.</p>"
    "<ul>"
    "<li>Changes save automatically one second after you stop typing.</li>"
    "<li>Owners can share documents with collaborators or delete them.</li>"
    "<li>You can import <code>.txt</code>, <code>.md</code>, and <code>.docx</code> files from the documents list.</li>"
    "</ul>"
)


def add_missing_columns(engine: Engine) -> None:
    """Add columns introduced after a database was first created. create_all only adds tables."""
    inspector = inspect(engine)
    if not inspector.has_table("users"):
        return

    existing_columns = {col["name"] for col in inspector.get_columns("users")}
    with engine.begin() as conn:
        if "password_hash" not in existing_columns:
            conn.execute(
                text("ALTER TABLE users ADD COLUMN password_hash VARCHAR(255) NOT NULL DEFAULT ''")
            )
        if "created_at" not in existing_columns:
            conn.execute(text("ALTER TABLE users ADD COLUMN created_at DATETIME"))
            conn.execute(
                text("UPDATE users SET created_at = :now WHERE created_at IS NULL"),
                {"now": utc_now()},
            )

        if inspector.has_table("documents"):
            document_columns = {col["name"] for col in inspector.get_columns("documents")}
            if "kind" not in document_columns:
                conn.execute(
                    text(
                        "ALTER TABLE documents "
                        "ADD COLUMN kind VARCHAR(16) NOT NULL DEFAULT 'document'"
                    )
                )
            if "sheet_data" not in document_columns:
                conn.execute(text("ALTER TABLE documents ADD COLUMN sheet_data JSON"))


def seed_initial_data(db: Session, settings: Settings) -> None:
    users_by_email: dict[str, User] = {}

    for email, name in DEMO_USERS:
        existing = db.scalar(select(User).where(User.email == email))
        if existing is None:
            existing = User(
                email=email,
                name=name,
                password_hash=hash_password(settings.demo_user_password),
                created_at=utc_now(),
            )
            db.add(existing)
            db.flush()
        elif not existing.password_hash:
            # Backfill password hash for demo accounts upgraded from an older local DB
            existing.password_hash = hash_password(settings.demo_user_password)
            db.add(existing)
            db.flush()
        users_by_email[email] = existing

    alice = users_by_email["alice@demo.test"]
    bob = users_by_email["bob@demo.test"]
    doc_count = db.scalar(select(func.count(Document.id))) or 0
    if doc_count == 0:
        welcome_doc = Document(
            owner_id=alice.id,
            title=WELCOME_TITLE,
            content_html=sanitize_html(WELCOME_HTML),
            version=1,
        )
        db.add(welcome_doc)
        db.flush()

        share = DocumentShare(
            document_id=welcome_doc.id,
            user_id=bob.id,
            role="editor",
        )
        db.add(share)

    add_demo_files(db, alice=alice, bob=bob, carol=users_by_email["carol@demo.test"])
    db.commit()
