"""Sample files for the demo accounts, chosen so that each access level and feature can be tried."""

from datetime import timedelta
from uuid import NAMESPACE_URL, UUID, uuid5

from sqlalchemy.orm import Session

from app.models import Comment, Document, DocumentShare, DocumentVersion, User, utc_now
from app.services.sanitization import sanitize_html

LAUNCH_DRAFT = (
    "<h1>Launch plan</h1>"
    "<p>We will open the beta to ten teams in January.</p>"
    "<h2>Next steps</h2>"
    "<ul><li><p>Finish the design review</p></li></ul>"
)
LAUNCH_PLAN = (
    "<h1>Launch plan</h1>"
    '<p>We will open the beta to <span style="background-color: rgba(250, 204, 21, 0.4)">'
    "fifty teams</span> in the first week of <strong>February</strong>.</p>"
    "<h2>Goals</h2>"
    '<ul data-list-style="square">'
    "<li><p>Every team shares at least one document</p></li>"
    '<li><p><span style="color: #1f9474">No lost edits</span>, even on a bad connection</p></li>'
    "</ul>"
    "<h2>Next steps</h2>"
    "<ol><li><p>Finish the design review</p></li>"
    "<li><p>Run a trial with two teams</p></li>"
    "<li><p>Write the support guide</p></li></ol>"
    "<h2>Risks</h2>"
    "<p>Support may be slow during the holidays.</p>"
)
INTERVIEW_NOTES = (
    "<h1>Customer interviews</h1>"
    "<p>Five short calls with people who write reports every week.</p>"
    "<h2>What we heard</h2>"
    "<ul><li><p>Reviews happen in email, so comments get lost.</p></li>"
    "<li><p>Nobody knows which copy is the latest.</p></li></ul>"
)
STYLE_GUIDE = (
    "<h1>Writing guide</h1>"
    "<p>Use short sentences. Say what the reader should do.</p>"
    "<h2>Words we use</h2>"
    "<p>Share, comment, suggest, restore.</p>"
)
TEAM_BUDGET: dict[str, object] = {
    "rows": 50,
    "cells": {
        "A1": "Item",
        "B1": "Planned",
        "C1": "Actual",
        "D1": "Difference",
        "A2": "Hosting",
        "B2": "1200",
        "C2": "1150",
        "D2": "=B2-C2",
        "A3": "Design",
        "B3": "3000",
        "C3": "3400",
        "D3": "=B3-C3",
        "A4": "Research",
        "B4": "800",
        "C4": "650",
        "D4": "=B4-C4",
        "A5": "Total",
        "B5": "=SUM(B2:B4)",
        "C5": "=SUM(C2:C4)",
        "D5": "=B5-C5",
    },
}


def _demo_id(name: str) -> UUID:
    """A fixed id, so that a restart finds a sample again even after someone renames it."""
    return uuid5(NAMESPACE_URL, f"docshare-demo/{name}")


def add_demo_files(db: Session, *, alice: User, bob: User, carol: User) -> None:
    """Add the samples that are missing. Existing ones, edited or not, are left alone."""
    now = utc_now()

    def add(name: str, owner: User, shares: dict[int, str], **content: object) -> UUID | None:
        document_id = _demo_id(name)
        if db.get(Document, document_id) is not None:
            return None
        db.add(
            Document(id=document_id, owner_id=owner.id, created_at=now, updated_at=now, **content)
        )
        db.flush()
        for user_id, role in shares.items():
            db.add(DocumentShare(document_id=document_id, user_id=user_id, role=role))
        return document_id

    launch_id = add(
        "launch-plan",
        alice,
        {bob.id: "commenter", carol.id: "viewer"},
        title="Launch plan",
        content_html=sanitize_html(LAUNCH_PLAN),
    )
    if launch_id is not None:
        for author, html, age in ((alice, LAUNCH_DRAFT, 2), (alice, LAUNCH_PLAN, 0)):
            saved_at = now - timedelta(days=age)
            db.add(
                DocumentVersion(
                    document_id=launch_id,
                    author_id=author.id,
                    title="Launch plan",
                    content_html=sanitize_html(html),
                    started_at=saved_at,
                    updated_at=saved_at,
                )
            )
        db.add_all(
            [
                Comment(
                    document_id=launch_id,
                    author_id=bob.id,
                    body="Is the support team ready for this many?",
                    quote="fifty teams",
                ),
                Comment(
                    document_id=launch_id,
                    author_id=bob.id,
                    kind="suggestion",
                    body="Two may not show us enough.",
                    quote="two teams",
                    replacement="five teams",
                ),
                Comment(
                    document_id=launch_id,
                    author_id=alice.id,
                    kind="note",
                    body="Ask Carol for the holiday rota.",
                    quote="holidays",
                ),
            ]
        )

    budget_id = add(
        "team-budget",
        alice,
        {bob.id: "editor"},
        kind="sheet",
        title="Team budget",
        sheet_data=TEAM_BUDGET,
    )
    if budget_id is not None:
        db.add(
            Comment(
                document_id=budget_id,
                author_id=bob.id,
                body="This includes the extra icon set.",
                quote="3400",
                anchor="C3",
            )
        )

    add(
        "interview-notes",
        carol,
        {alice.id: "viewer"},
        title="Customer interviews",
        content_html=sanitize_html(INTERVIEW_NOTES),
    )
    add(
        "writing-guide",
        bob,
        {alice.id: "manager"},
        title="Writing guide",
        content_html=sanitize_html(STYLE_GUIDE),
    )
