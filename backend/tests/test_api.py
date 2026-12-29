import asyncio
import io
from pathlib import Path
from typing import Any
from uuid import UUID
import zipfile

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, func, inspect, select, text

from app.config import load_settings, normalize_database_url
from app.main import create_app
from app.models import Document, DocumentShare, User
from app.services.auth_service import CSRF_COOKIE_NAME, SESSION_COOKIE_NAME
from tests.conftest import AuthenticatedClient, DEMO_PASSWORD


def _make_minimal_docx(text: str) -> bytes:
    """Create a valid minimal OOXML .docx archive for mammoth import tests."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(
            "[Content_Types].xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/word/document.xml" '
            'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
            "</Types>",
        )
        zf.writestr(
            "_rels/.rels",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" '
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
            'Target="word/document.xml"/>'
            "</Relationships>",
        )
        zf.writestr(
            "word/document.xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            "<w:body><w:p><w:r><w:t>"
            f"{text}"
            "</w:t></w:r></w:p></w:body></w:document>",
        )
    return buf.getvalue()


def test_database_url_rewrite() -> None:
    assert (
        normalize_database_url("postgresql://user:pass@localhost:5432/docshare")
        == "postgresql+psycopg://user:pass@localhost:5432/docshare"
    )
    assert normalize_database_url("sqlite:///./local.db") == "sqlite:///./local.db"


def test_health_and_unauthenticated_guards(client: TestClient) -> None:
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok", "database": "ok"}

    # Protected routes reject unauthenticated access
    assert client.get("/api/me").status_code == 401
    assert client.get("/api/documents").status_code == 401
    assert client.post("/api/documents", json={"title": "Unauth"}).status_code == 401
    # Public user enumeration endpoint is removed
    assert client.get("/api/users").status_code == 404


def test_registration_password_strength_and_scrypt_hashing(
    app_instance: FastAPI,
    client: TestClient,
) -> None:
    # Weak passwords rejected
    for weak in ("short1A", "alllowercase1", "ALLUPPERCASE1", "NoDigitsHere"):
        resp = client.post(
            "/api/register",
            json={"name": "Dana", "email": "dana@demo.test", "password": weak},
        )
        assert resp.status_code == 400

    # Strong password registers cleanly and sets HttpOnly session cookie + CSRF cookie
    ok = client.post(
        "/api/register",
        json={"name": "Dana", "email": "Dana@Demo.Test", "password": "StrongPassword1"},
    )
    assert ok.status_code == 201
    body = ok.json()
    assert body["user"]["email"] == "dana@demo.test"
    assert body["user"]["name"] == "Dana"
    assert "token" not in body
    assert isinstance(body["csrf_token"], str) and len(body["csrf_token"]) >= 32

    set_cookies = ok.headers.get_list("set-cookie")
    session_cookie_header = next(c for c in set_cookies if c.startswith(f"{SESSION_COOKIE_NAME}="))
    assert "httponly" in session_cookie_header.lower()
    assert "samesite=lax" in session_cookie_header.lower()

    # Password is stored as a salted scrypt hash, never plaintext
    with app_instance.state.session_factory() as db:
        dana = db.scalar(select(User).where(User.email == "dana@demo.test"))
        assert dana is not None
        assert dana.password_hash.startswith("scrypt$")
        assert "StrongPassword1" not in dana.password_hash

    # Duplicate email registration fails with 409
    dup = client.post(
        "/api/register",
        json={"name": "Dana 2", "email": "dana@demo.test", "password": "StrongPassword1"},
    )
    assert dup.status_code == 409


def test_login_generic_errors_csrf_protection_and_logout_revocation(
    app_instance: FastAPI,
) -> None:
    user_client = AuthenticatedClient(app_instance)
    try:
        # Unknown email and wrong password return identical generic 401 message
        bad_email = user_client.login("unknown@demo.test", DEMO_PASSWORD)
        bad_pass = user_client.login("alice@demo.test", "WrongPass999")
        assert bad_email.status_code == 401
        assert bad_pass.status_code == 401
        assert bad_email.json()["detail"] == bad_pass.json()["detail"]

        # Valid login succeeds
        ok = user_client.login("alice@demo.test", DEMO_PASSWORD)
        assert ok.status_code == 200
        assert user_client.get("/api/me").status_code == 200

        # Mutating request without X-CSRF-Token or with bad X-CSRF-Token is blocked (403)
        no_csrf = user_client.raw_post("/api/documents", json={"title": "CSRF test"})
        assert no_csrf.status_code == 403
        bad_csrf = user_client.raw_post(
            "/api/documents",
            json={"title": "CSRF test"},
            headers={"X-CSRF-Token": "forged-token"},
        )
        assert bad_csrf.status_code == 403

        # Logout without CSRF token is also blocked
        assert user_client.raw_post("/api/logout").status_code == 403

        # Capture the session cookie BEFORE logging out to test replay prevention
        captured_session_cookie = user_client.cookies.get(SESSION_COOKIE_NAME)
        captured_csrf_cookie = user_client.cookies.get(CSRF_COOKIE_NAME)
        assert captured_session_cookie is not None
        assert captured_csrf_cookie is not None

        # Valid logout revokes the session on the server
        logout_resp = user_client.post("/api/logout")
        assert logout_resp.status_code == 204
        assert user_client.get("/api/me").status_code == 401

        # Replaying the pre-logout cookie fails with 401 because the DB session is revoked
        replay_client = TestClient(app_instance)
        try:
            replay_client.cookies.set(SESSION_COOKIE_NAME, captured_session_cookie)
            replay_client.cookies.set(CSRF_COOKIE_NAME, captured_csrf_cookie)
            assert replay_client.get("/api/me").status_code == 401
            assert replay_client.get("/api/documents").status_code == 401
        finally:
            replay_client.close()
    finally:
        user_client.close()


def test_seed_is_idempotent_across_restarts(tmp_path: Path) -> None:
    db_url = f"sqlite:///{(tmp_path / 'seed.sqlite3').as_posix()}"

    app1 = create_app(database_url=db_url)
    with TestClient(app1):
        pass

    app2 = create_app(database_url=db_url)
    with TestClient(app2):
        alice = AuthenticatedClient(app2)
        bob = AuthenticatedClient(app2)
        try:
            assert alice.login("alice@demo.test", DEMO_PASSWORD).status_code == 200
            assert bob.login("bob@demo.test", DEMO_PASSWORD).status_code == 200
            assert len(alice.get("/api/documents").json()["owned"]) == 3
            assert len(bob.get("/api/documents").json()["shared"]) == 3
        finally:
            alice.close()
            bob.close()


def test_carol_gets_404_on_alice_document_for_read_and_save(login_as: Any) -> None:
    alice = login_as("alice@demo.test")
    carol = login_as("carol@demo.test")

    created = alice.post(
        "/api/documents",
        json={"title": "Alice Private", "content_html": "<p>Secret notes</p>"},
    )
    assert created.status_code == 201
    doc_id = created.json()["id"]

    assert carol.get(f"/api/documents/{doc_id}").status_code == 404
    assert (
        carol.patch(
            f"/api/documents/{doc_id}",
            json={"content_html": "<p>Hacked</p>", "version": 1},
        ).status_code
        == 404
    )
    assert carol.delete(f"/api/documents/{doc_id}").status_code == 404
    assert carol.get(f"/api/documents/{doc_id}/shares").status_code == 404


def test_bob_can_edit_after_sharing_gets_403_on_owner_actions_and_404_after_removal(
    login_as: Any,
) -> None:
    alice = login_as("alice@demo.test")
    bob = login_as("bob@demo.test")

    created = alice.post(
        "/api/documents",
        json={"title": "Team Spec", "content_html": "<p>Initial draft</p>"},
    )
    assert created.status_code == 201
    doc_id = created.json()["id"]

    # Before sharing, Bob gets 404
    assert bob.get(f"/api/documents/{doc_id}").status_code == 404

    # Alice shares with Bob as editor
    share_resp = alice.post(
        f"/api/documents/{doc_id}/shares",
        json={"email": "bob@demo.test", "role": "editor"},
    )
    assert share_resp.status_code == 201
    assert share_resp.json()["role"] == "editor"
    bob_user_id = share_resp.json()["user_id"]

    # Bob can read and edit
    read_resp = bob.get(f"/api/documents/{doc_id}")
    assert read_resp.status_code == 200
    assert read_resp.json()["title"] == "Team Spec"

    edit_resp = bob.patch(
        f"/api/documents/{doc_id}",
        json={"content_html": "<p>Edited by Bob</p>", "version": 1},
    )
    assert edit_resp.status_code == 200
    assert edit_resp.json()["version"] == 2
    assert edit_resp.json()["content_html"] == "<p>Edited by Bob</p>"

    # Bob gets 403 on sharing and deleting
    assert bob.get(f"/api/documents/{doc_id}/shares").status_code == 403
    assert (
        bob.post(
            f"/api/documents/{doc_id}/shares",
            json={"email": "carol@demo.test"},
        ).status_code
        == 403
    )
    assert bob.delete(f"/api/documents/{doc_id}/shares/{bob_user_id}").status_code == 403
    assert bob.delete(f"/api/documents/{doc_id}").status_code == 403

    # Alice removes Bob's share
    assert alice.delete(f"/api/documents/{doc_id}/shares/{bob_user_id}").status_code == 204

    # Bob gets 404 after removal for both read and save
    assert bob.get(f"/api/documents/{doc_id}").status_code == 404
    assert (
        bob.patch(
            f"/api/documents/{doc_id}",
            json={"content_html": "<p>Should fail</p>", "version": 2},
        ).status_code
        == 404
    )


def test_old_version_returns_409_and_changes_nothing(login_as: Any) -> None:
    alice = login_as("alice@demo.test")

    created = alice.post(
        "/api/documents",
        json={"title": "Versioned", "content_html": "<p>v1</p>"},
    ).json()
    doc_id = created["id"]

    # Update v1 -> v2
    v2 = alice.patch(
        f"/api/documents/{doc_id}",
        json={"title": "Versioned v2", "content_html": "<p>v2</p>", "version": 1},
    )
    assert v2.status_code == 200
    assert v2.json()["version"] == 2

    # Stale update with version=1 fails with 409
    stale = alice.patch(
        f"/api/documents/{doc_id}",
        json={"title": "Stale Title", "content_html": "<p>stale</p>", "version": 1},
    )
    assert stale.status_code == 409

    # Verify nothing changed
    current = alice.get(f"/api/documents/{doc_id}").json()
    assert current["version"] == 2
    assert current["title"] == "Versioned v2"
    assert current["content_html"] == "<p>v2</p>"


def test_formatting_survives_save_and_reload(login_as: Any) -> None:
    alice = login_as("alice@demo.test")
    rich_html = (
        "<h1>Heading 1</h1>"
        "<h2>Heading 2</h2>"
        "<h3>Heading 3</h3>"
        "<p><strong>Bold</strong>, <em>italic</em>, <u>underline</u>, <s>strike</s></p>"
        "<ul><li>Bullet item</li></ul>"
        "<ol><li>Numbered item</li></ol>"
        "<blockquote><p>Quoted text</p></blockquote>"
        "<pre><code>const x = 1;</code></pre>"
        "<hr>"
        '<p><a href="https://example.com">Example</a><br>Next line</p>'
    )

    doc = alice.post("/api/documents", json={"title": "Formatted"}).json()
    doc_id = doc["id"]

    saved = alice.patch(
        f"/api/documents/{doc_id}",
        json={"content_html": rich_html, "version": 1},
    )
    assert saved.status_code == 200

    reloaded = alice.get(f"/api/documents/{doc_id}").json()
    html = reloaded["content_html"]
    for snippet in (
        "<h1>Heading 1</h1>",
        "<h2>Heading 2</h2>",
        "<h3>Heading 3</h3>",
        "<strong>Bold</strong>",
        "<em>italic</em>",
        "<u>underline</u>",
        "<s>strike</s>",
        "<ul><li>Bullet item</li></ul>",
        "<ol><li>Numbered item</li></ol>",
        "<blockquote><p>Quoted text</p></blockquote>",
        "<pre><code>const x = 1;</code></pre>",
        "<hr>",
        'href="https://example.com"',
        "<br>",
    ):
        assert snippet in html


def test_script_tags_and_onclick_are_removed(login_as: Any) -> None:
    alice = login_as("alice@demo.test")
    dirty_html = (
        '<p onclick="alert(1)">Safe text</p>'
        "<script>alert('xss')</script>"
        '<a href="javascript:alert(2)" onclick="steal()">Bad link</a>'
        '<img src="x" onerror="alert(3)">'
    )

    created = alice.post(
        "/api/documents",
        json={"title": "XSS Check", "content_html": dirty_html},
    )
    assert created.status_code == 201
    cleaned = created.json()["content_html"]

    assert "<script" not in cleaned.lower()
    assert "alert(" not in cleaned.lower()
    assert "onclick" not in cleaned.lower()
    assert "onerror" not in cleaned.lower()
    assert "javascript:" not in cleaned.lower()
    assert "<img" not in cleaned.lower()
    assert "<p>Safe text</p>" in cleaned


def test_markdown_import_and_rejected_files(login_as: Any) -> None:
    alice = login_as("alice@demo.test")

    # .md imports cleanly and sanitizes script tags
    md_content = b"# Meeting Notes\n\n- **Action**: ship v1\n\n<script>alert(1)</script>\n"
    md_resp = alice.post(
        "/api/documents/import",
        files={"file": ("meeting-notes.md", md_content, "text/markdown")},
    )
    assert md_resp.status_code == 201
    md_doc = md_resp.json()
    assert md_doc["title"] == "meeting-notes"
    assert "<h1>Meeting Notes</h1>" in md_doc["content_html"]
    assert "<strong>Action</strong>" in md_doc["content_html"]
    assert "<script" not in md_doc["content_html"].lower()

    # .txt imports cleanly
    txt_resp = alice.post(
        "/api/documents/import",
        files={"file": ("notes.txt", b"Line one\nLine two\n\nSecond para", "text/plain")},
    )
    assert txt_resp.status_code == 201
    assert "<p>Line one<br>Line two</p><p>Second para</p>" in txt_resp.json()["content_html"]

    # .docx imports cleanly
    docx_bytes = _make_minimal_docx("Hello from Word")
    docx_resp = alice.post(
        "/api/documents/import",
        files={
            "file": (
                "report.docx",
                docx_bytes,
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert docx_resp.status_code == 201
    assert docx_resp.json()["title"] == "report"
    assert "Hello from Word" in docx_resp.json()["content_html"]

    # .pdf is refused
    pdf_resp = alice.post(
        "/api/documents/import",
        files={"file": ("brochure.pdf", b"%PDF-1.4 fake pdf", "application/pdf")},
    )
    assert pdf_resp.status_code == 400
    assert ".txt, .md, .docx, or .csv" in pdf_resp.json()["detail"]

    # Files over 2 MB are refused
    oversized = b"a" * (2 * 1024 * 1024 + 1)
    big_resp = alice.post(
        "/api/documents/import",
        files={"file": ("huge.md", oversized, "text/markdown")},
    )
    assert big_resp.status_code == 413
    assert "2 MB" in big_resp.json()["detail"]

    # Corrupted .docx is refused with clear message
    bad_docx = alice.post(
        "/api/documents/import",
        files={"file": ("broken.docx", b"not a real zip archive", "application/octet-stream")},
    )
    assert bad_docx.status_code == 400
    assert "Could not read" in bad_docx.json()["detail"]


def test_title_normalization_and_share_validation_and_cascade_delete(
    app_instance: FastAPI,
    login_as: Any,
) -> None:
    alice = login_as("alice@demo.test")

    # Empty / whitespace title -> "Untitled document"
    untitled = alice.post("/api/documents", json={"title": "   "}).json()
    assert untitled["title"] == "Untitled document"

    # Over 200 chars -> trimmed to 200
    long_title = "  " + ("A" * 250) + "  "
    patched = alice.patch(
        f"/api/documents/{untitled['id']}",
        json={"title": long_title, "version": 1},
    ).json()
    assert len(patched["title"]) == 200

    # Share error cases: unknown email, self, duplicate
    unknown = alice.post(
        f"/api/documents/{untitled['id']}/shares",
        json={"email": "nobody@demo.test"},
    )
    assert unknown.status_code == 404
    assert "No user found" in unknown.json()["detail"]

    self_share = alice.post(
        f"/api/documents/{untitled['id']}/shares",
        json={"email": "alice@demo.test"},
    )
    assert self_share.status_code == 400
    assert "yourself" in self_share.json()["detail"].lower()

    first_share = alice.post(
        f"/api/documents/{untitled['id']}/shares",
        json={"email": "bob@demo.test"},
    )
    assert first_share.status_code == 201

    dup_share = alice.post(
        f"/api/documents/{untitled['id']}/shares",
        json={"email": "bob@demo.test"},
    )
    assert dup_share.status_code == 409
    assert "already shared" in dup_share.json()["detail"].lower()

    # Delete document cascades its shares
    assert alice.delete(f"/api/documents/{untitled['id']}").status_code == 204

    with app_instance.state.session_factory() as db:
        remaining_shares = db.scalar(
            select(func.count())
            .select_from(DocumentShare)
            .where(DocumentShare.document_id == UUID(untitled["id"]))
        )
        assert remaining_shares == 0
        assert db.scalar(select(func.count(User.id))) == 3
        assert db.get(Document, UUID(untitled["id"])) is None


def test_documents_listed_newest_first(login_as: Any) -> None:
    alice = login_as("alice@demo.test")

    first = alice.post("/api/documents", json={"title": "First"}).json()
    second = alice.post("/api/documents", json={"title": "Second"}).json()

    listed = alice.get("/api/documents").json()["owned"]
    titles = [doc["title"] for doc in listed]
    assert titles.index("Second") < titles.index("First")

    # Updating First makes it newest
    alice.patch(
        f"/api/documents/{first['id']}",
        json={"title": "First Updated", "content_html": "<p>Preview content</p>", "version": 1},
    )
    relisted = alice.get("/api/documents").json()["owned"]
    assert relisted[0]["id"] == first["id"]
    assert relisted[1]["id"] == second["id"]
    assert "<p>Preview content</p>" in relisted[0]["preview_html"]


def test_access_levels_viewer_editor_manager_and_owner_only_delete(login_as: Any) -> None:
    alice = login_as("alice@demo.test")
    bob = login_as("bob@demo.test")
    carol = login_as("carol@demo.test")

    created = alice.post(
        "/api/documents",
        json={"title": "Roadmap", "content_html": "<p>Q1 goals</p>"},
    ).json()
    doc_id = created["id"]
    assert created["current_user_role"] == "owner"

    # Default share role is viewer (least privilege)
    bob_share = alice.post(
        f"/api/documents/{doc_id}/shares",
        json={"email": "bob@demo.test"},
    )
    assert bob_share.status_code == 201
    assert bob_share.json()["role"] == "viewer"
    bob_id = bob_share.json()["user_id"]

    # Viewer can read, but gets 403 on edit, sharing, and deleting
    bob_doc = bob.get(f"/api/documents/{doc_id}")
    assert bob_doc.status_code == 200
    assert bob_doc.json()["current_user_role"] == "viewer"
    assert (
        bob.patch(
            f"/api/documents/{doc_id}",
            json={"content_html": "<p>Nope</p>", "version": 1},
        ).status_code
        == 403
    )
    assert bob.get(f"/api/documents/{doc_id}/shares").status_code == 403
    assert bob.delete(f"/api/documents/{doc_id}").status_code == 403

    # Owner promotes Bob to manager
    promoted = alice.patch(
        f"/api/documents/{doc_id}/shares/{bob_id}",
        json={"role": "manager"},
    )
    assert promoted.status_code == 200
    assert promoted.json()["role"] == "manager"

    # Manager can edit and manage shares (invite Carol as viewer, upgrade Carol to editor, remove Carol)
    bob_edit = bob.patch(
        f"/api/documents/{doc_id}",
        json={"content_html": "<p>Manager update</p>", "version": 1},
    )
    assert bob_edit.status_code == 200
    assert bob_edit.json()["current_user_role"] == "manager"
    assert bob_edit.json()["version"] == 2

    carol_share = bob.post(
        f"/api/documents/{doc_id}/shares",
        json={"email": "carol@demo.test", "role": "viewer"},
    )
    assert carol_share.status_code == 201
    carol_id = carol_share.json()["user_id"]

    # Manager cannot edit own role or share with owner
    assert bob.patch(f"/api/documents/{doc_id}/shares/{bob_id}", json={"role": "viewer"}).status_code == 400
    assert (
        bob.post(
            f"/api/documents/{doc_id}/shares",
            json={"email": "alice@demo.test", "role": "viewer"},
        ).status_code
        == 400
    )

    # Manager upgrades Carol to editor -> Carol can edit but cannot manage shares or delete
    assert bob.patch(f"/api/documents/{doc_id}/shares/{carol_id}", json={"role": "editor"}).status_code == 200
    assert (
        carol.patch(
            f"/api/documents/{doc_id}",
            json={"content_html": "<p>Carol edit</p>", "version": 2},
        ).status_code
        == 200
    )
    assert carol.get(f"/api/documents/{doc_id}/shares").status_code == 403
    assert carol.delete(f"/api/documents/{doc_id}").status_code == 403

    # Manager STILL cannot delete the document (owner only!)
    assert bob.delete(f"/api/documents/{doc_id}").status_code == 403

    # Manager can remove Carol
    assert bob.delete(f"/api/documents/{doc_id}/shares/{carol_id}").status_code == 204
    assert carol.get(f"/api/documents/{doc_id}").status_code == 404

    # Only owner can delete the document
    assert alice.delete(f"/api/documents/{doc_id}").status_code == 204


def test_collaborator_search_threshold_and_exclusions(
    client: TestClient,
    login_as: Any,
) -> None:
    # Unauthenticated search is rejected
    assert client.get("/api/users/search?q=bo").status_code == 401

    alice = login_as("alice@demo.test")
    doc = alice.post("/api/documents", json={"title": "Search Test"}).json()
    doc_id = doc["id"]

    # Queries shorter than 2 chars return empty list
    assert alice.get(f"/api/users/search?q=b&document_id={doc_id}").json() == []

    # 2+ chars matches Bob and excludes self (Alice)
    res_demo = alice.get(f"/api/users/search?q=demo&document_id={doc_id}").json()
    emails = {u["email"] for u in res_demo}
    assert "alice@demo.test" not in emails
    assert {"bob@demo.test", "carol@demo.test"} <= emails

    # Once shared with Bob, Bob is excluded for that document
    assert alice.post(f"/api/documents/{doc_id}/shares", json={"email": "bob@demo.test"}).status_code == 201
    res_after = alice.get(f"/api/users/search?q=bo&document_id={doc_id}").json()
    assert all(u["email"] != "bob@demo.test" for u in res_after)


def test_notifications_created_on_share_role_update_and_read_flow(
    app_instance: FastAPI,
    login_as: Any,
) -> None:
    import asyncio

    alice = login_as("alice@demo.test")
    carol = login_as("carol@demo.test")

    doc = alice.post("/api/documents", json={"title": "Launch Plan"}).json()
    doc_id = doc["id"]

    # Carol starts with no unread notifications
    initial = carol.get("/api/notifications").json()
    assert initial["unread_count"] == 0

    # Verify NotificationHub live subscriber receives pushed payload
    loop = asyncio.new_event_loop()
    received_live: list[dict[str, Any]] = []
    hub = app_instance.state.notification_hub
    carol_id = carol.get("/api/me").json()["user"]["id"]

    async def _attach() -> Any:
        return hub.subscribe(carol_id)

    subscriber = loop.run_until_complete(_attach())
    try:
        share_resp = alice.post(
            f"/api/documents/{doc_id}/shares",
            json={"email": "carol@demo.test", "role": "viewer"},
        )
        assert share_resp.status_code == 201

        async def _pull() -> dict[str, Any]:
            _, payload = await asyncio.wait_for(subscriber.queue.get(), timeout=2.0)
            return payload

        received_live.append(loop.run_until_complete(_pull()))
    finally:
        hub.unsubscribe(carol_id, subscriber)
        loop.close()

    assert len(received_live) == 1
    assert "Launch Plan" in received_live[0]["message"]
    assert "Viewer" in received_live[0]["message"]

    # Persisted notifications endpoint reflects unread notification
    notifs = carol.get("/api/notifications").json()
    assert notifs["unread_count"] == 1
    first_id = notifs["items"][0]["id"]
    assert notifs["items"][0]["is_read"] is False

    # Role update sends a second notification
    assert (
        alice.patch(
            f"/api/documents/{doc_id}/shares/{carol_id}",
            json={"role": "editor"},
        ).status_code
        == 200
    )
    notifs2 = carol.get("/api/notifications").json()
    assert notifs2["unread_count"] == 2
    assert "Editor" in notifs2["items"][0]["message"]

    # Mark one read -> unread_count drops to 1
    marked = carol.post(f"/api/notifications/{first_id}/read")
    assert marked.status_code == 200
    assert marked.json()["is_read"] is True
    assert carol.get("/api/notifications").json()["unread_count"] == 1

    # Mark all read -> unread_count drops to 0
    assert carol.post("/api/notifications/read-all").status_code == 204
    assert carol.get("/api/notifications").json()["unread_count"] == 0


def test_production_refuses_missing_or_weak_jwt_secret(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.delenv("COOKIE_SECURE", raising=False)
    monkeypatch.setenv("DATABASE_URL", "sqlite://")

    for weak in ("", "dev-only-insecure-secret-change-me", "too-short"):
        monkeypatch.setenv("JWT_SECRET", weak)
        with pytest.raises(RuntimeError, match="JWT_SECRET"):
            load_settings()

    monkeypatch.setenv("JWT_SECRET", "x" * 32)
    assert load_settings().cookie_secure is True


def test_notification_stream_does_not_hold_a_database_connection(
    app_instance: FastAPI, login_as: Any
) -> None:
    bob = login_as("bob@demo.test")
    scope_cookie = "; ".join(f"{key}={value}" for key, value in bob.cookies.items())

    async def open_stream_and_count_connections() -> int:
        started = asyncio.Event()
        closing = asyncio.Event()

        async def receive() -> dict[str, Any]:
            await closing.wait()
            return {"type": "http.disconnect"}

        async def send(message: dict[str, Any]) -> None:
            if message["type"] == "http.response.body":
                started.set()

        scope = {
            "type": "http",
            "asgi": {"version": "3.0", "spec_version": "2.3"},
            "http_version": "1.1",
            "method": "GET",
            "scheme": "http",
            "path": "/api/notifications/stream",
            "raw_path": b"/api/notifications/stream",
            "query_string": b"",
            "root_path": "",
            "headers": [(b"cookie", scope_cookie.encode())],
            "client": ("test", 1),
            "server": ("test", 80),
        }
        request = asyncio.create_task(app_instance(scope, receive, send))
        await asyncio.wait_for(started.wait(), timeout=5)
        in_use = app_instance.state.engine.pool.checkedout()
        closing.set()
        await asyncio.wait_for(request, timeout=5)
        return in_use

    assert asyncio.run(open_stream_and_count_connections()) == 0


def test_sheet_saves_and_reloads_cells(login_as: Any) -> None:
    alice = login_as("alice@demo.test")
    sheet = alice.post("/api/documents", json={"kind": "sheet"}).json()
    assert sheet["kind"] == "sheet"
    assert sheet["title"] == "Untitled sheet"

    data = {"rows": 60, "cells": {"A1": "Rent", "B1": "1200", "B2": "=SUM(B1:B1)", "Z60": "<b>"}}
    saved = alice.patch(f"/api/documents/{sheet['id']}", json={"sheet_data": data, "version": 1})
    assert saved.status_code == 200
    assert alice.get(f"/api/documents/{sheet['id']}").json()["sheet_data"] == data

    listed = alice.get("/api/documents").json()["owned"]
    assert {doc["kind"] for doc in listed} == {"document", "sheet"}


def test_sheet_rejects_bad_cells_and_mixed_content(login_as: Any) -> None:
    alice = login_as("alice@demo.test")
    sheet_url = f"/api/documents/{alice.post('/api/documents', json={'kind': 'sheet'}).json()['id']}"
    doc_url = f"/api/documents/{alice.post('/api/documents', json={}).json()['id']}"

    for cells in ({"A0": "x"}, {"A51": "x"}, {"AA1": "x"}, {"A1": "x" * 1001}):
        payload = {"sheet_data": {"rows": 50, "cells": cells}, "version": 1}
        assert alice.patch(sheet_url, json=payload).status_code == 422

    text_on_sheet = alice.patch(sheet_url, json={"content_html": "<p>x</p>", "version": 1})
    assert text_on_sheet.status_code == 400
    cells_on_doc = alice.patch(doc_url, json={"sheet_data": {"cells": {"A1": "x"}}, "version": 1})
    assert cells_on_doc.status_code == 400
    assert alice.get(sheet_url).json()["version"] == 1


def test_csv_import_becomes_a_sheet(login_as: Any) -> None:
    alice = login_as("alice@demo.test")

    def upload(content: bytes) -> Any:
        return alice.post("/api/documents/import", files={"file": ("budget.csv", content, "text/csv")})

    imported = upload(b'Item,Cost\r\n"Food, drink",42\r\n,=SUM(B2:B2)\r\n').json()
    assert imported["kind"] == "sheet"
    assert imported["title"] == "budget"
    assert imported["sheet_data"]["cells"] == {
        "A1": "Item",
        "B1": "Cost",
        "A2": "Food, drink",
        "B2": "42",
        "B3": "=SUM(B2:B2)",
    }

    too_long = upload(b"x\n" * 501)
    assert too_long.status_code == 400
    assert "500 rows" in too_long.json()["detail"]


def test_older_databases_gain_the_sheet_columns(tmp_path: Path) -> None:
    db_url = f"sqlite:///{(tmp_path / 'old.sqlite3').as_posix()}"
    with TestClient(create_app(database_url=db_url)):
        pass
    engine = create_engine(db_url)
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE documents DROP COLUMN kind"))
        conn.execute(text("ALTER TABLE documents DROP COLUMN sheet_data"))

    with TestClient(create_app(database_url=db_url)):
        pass
    assert {"kind", "sheet_data"} <= {col["name"] for col in inspect(engine).get_columns("documents")}
    with engine.connect() as conn:
        assert conn.scalar(text("SELECT kind FROM documents")) == "document"
    engine.dispose()


def test_text_formatting_is_kept_and_other_styles_are_removed(login_as: Any) -> None:
    alice = login_as("alice@demo.test")
    html = (
        '<p><span style="color: #b91c1c; font-size: 24px; position: fixed">Red</span></p>'
        '<ul data-list-style="square"><li>One</li></ul>'
        '<ol data-list-style="url(x)"><li>Two</li></ol>'
        '<p style="color: red">Plain</p>'
    )
    saved = alice.post("/api/documents", json={"content_html": html}).json()["content_html"]
    assert "color:#b91c1c" in saved.replace(": ", ":")
    assert "font-size:24px" in saved.replace(": ", ":")
    assert "position" not in saved
    assert '<ul data-list-style="square">' in saved
    assert "<ol><li>Two" in saved
    assert "<p>Plain</p>" in saved


def test_uploaded_fonts_follow_document_access(login_as: Any) -> None:
    alice = login_as("alice@demo.test")
    bob = login_as("bob@demo.test")
    carol = login_as("carol@demo.test")
    doc_id = alice.post("/api/documents", json={}).json()["id"]
    alice.post(f"/api/documents/{doc_id}/shares", json={"email": "bob@demo.test", "role": "viewer"})
    url = f"/api/documents/{doc_id}/fonts"
    font_file = {"file": ("Brand_Sans-Bold.woff2", b"wOF2 test data", "font/woff2")}

    created = alice.post(url, files=font_file)
    assert created.status_code == 201
    assert created.json()["name"] == "Brand Sans Bold"
    font_url = f"{url}/{created.json()['id']}"

    downloaded = bob.get(font_url)
    assert downloaded.content == b"wOF2 test data"
    assert downloaded.headers["content-type"] == "font/woff2"
    assert carol.get(font_url).status_code == 404
    assert bob.post(url, files=font_file).status_code == 403

    assert alice.post(url, files=font_file).status_code == 409
    not_a_font = {"file": ("evil.ttf", b"<html></html>", "font/ttf")}
    assert alice.post(url, files=not_a_font).status_code == 400
    too_big = {"file": ("big.woff2", b"wOF2" + b"0" * (2 * 1024 * 1024), "font/woff2")}
    assert alice.post(url, files=too_big).status_code == 413
    assert alice.delete(f"/api/documents/{doc_id}").status_code == 204


def _shared_document(owner: Any, email: str, role: str) -> str:
    doc_id = owner.post(
        "/api/documents", json={"title": "Plan", "content_html": "<p>We need fifty teams.</p>"}
    ).json()["id"]
    owner.post(f"/api/documents/{doc_id}/shares", json={"email": email, "role": role})
    return doc_id


def test_commenter_can_comment_and_suggest_but_not_edit(login_as: Any) -> None:
    alice = login_as("alice@demo.test")
    bob = login_as("bob@demo.test")
    carol = login_as("carol@demo.test")
    doc_id = _shared_document(alice, "bob@demo.test", "commenter")
    url = f"/api/documents/{doc_id}/comments"

    edit = {"content_html": "<p>x</p>", "version": 1}
    assert bob.patch(f"/api/documents/{doc_id}", json=edit).status_code == 403
    assert carol.get(url).status_code == 404
    assert carol.post(url, json={"body": "hi"}).status_code == 404

    comment = bob.post(url, json={"body": "Sure?", "quote": "fifty teams", "anchor": "9"})
    assert comment.status_code == 201
    suggestion = bob.post(
        url, json={"kind": "suggestion", "quote": "fifty", "replacement": "twenty"}
    ).json()
    notes = alice.get("/api/notifications").json()["items"]
    assert [item["message"] for item in notes] == [
        'Bob suggested a change to "Plan".',
        'Bob commented on "Plan".',
    ]

    # Only someone who can edit decides on a suggestion, and only once.
    suggestion_url = f"{url}/{suggestion['id']}"
    assert bob.patch(suggestion_url, json={"status": "accepted"}).status_code == 403
    assert alice.patch(suggestion_url, json={"status": "resolved"}).status_code == 400
    accepted = alice.patch(suggestion_url, json={"status": "accepted"}).json()
    assert (accepted["status"], accepted["closed_by_name"]) == ("accepted", "Alice")
    assert alice.patch(suggestion_url, json={"status": "rejected"}).status_code == 409

    reply = alice.post(url, json={"body": "Yes", "parent_id": comment.json()["id"]})
    assert reply.status_code == 201
    assert "replied" in bob.get("/api/notifications").json()["items"][0]["message"]
    assert bob.delete(f"{url}/{reply.json()['id']}").status_code == 403
    assert alice.delete(f"{url}/{comment.json()['id']}").status_code == 204
    assert [item["id"] for item in bob.get(url).json()] == [suggestion["id"]]


def test_viewer_can_only_write_private_notes(login_as: Any) -> None:
    alice = login_as("alice@demo.test")
    bob = login_as("bob@demo.test")
    doc_id = _shared_document(alice, "bob@demo.test", "viewer")
    url = f"/api/documents/{doc_id}/comments"

    assert bob.post(url, json={"body": "hi"}).status_code == 403
    note = bob.post(url, json={"kind": "note", "body": "Ask about budget"}).json()
    assert [item["body"] for item in bob.get(url).json()] == ["Ask about budget"]
    assert alice.get(url).json() == []
    assert alice.delete(f"{url}/{note['id']}").status_code == 404
    assert alice.get("/api/notifications").json()["items"] == []


def test_version_history_merges_autosaves_and_restores(login_as: Any) -> None:
    alice = login_as("alice@demo.test")
    bob = login_as("bob@demo.test")
    carol = login_as("carol@demo.test")
    doc_id = _shared_document(alice, "bob@demo.test", "editor")
    alice.post(f"/api/documents/{doc_id}/shares", json={"email": "carol@demo.test"})
    url = f"/api/documents/{doc_id}"

    for version, person, content in ((1, alice, "a1"), (2, alice, "a2"), (3, bob, "b1")):
        saved = person.patch(url, json={"content_html": f"<p>{content}</p>", "version": version})
        assert saved.status_code == 200

    versions = carol.get(f"{url}/versions").json()
    assert [item["author_name"] for item in versions] == ["Bob", "Alice", "Alice"]
    contents = [
        carol.get(f"{url}/versions/{item['id']}").json()["content_html"] for item in versions
    ]
    assert contents == ["<p>b1</p>", "<p>a2</p>", "<p>We need fifty teams.</p>"]

    restore_url = f"{url}/versions/{versions[1]['id']}/restore"
    assert carol.post(restore_url, json={"version": 4}).status_code == 403
    assert bob.post(restore_url, json={"version": 3}).status_code == 409
    assert bob.post(restore_url, json={"version": 4}).json() == {"version": 5}
    assert alice.get(url).json()["content_html"] == "<p>a2</p>"
    assert len(alice.get(f"{url}/versions").json()) == 4


def test_sheet_versions_restore_cells(login_as: Any) -> None:
    alice = login_as("alice@demo.test")
    url = f"/api/documents/{alice.post('/api/documents', json={'kind': 'sheet'}).json()['id']}"
    sheet = {"rows": 50, "cells": {"A1": "1"}}
    alice.patch(url, json={"sheet_data": sheet, "version": 1})
    oldest = alice.get(f"{url}/versions").json()[-1]
    alice.post(f"{url}/versions/{oldest['id']}/restore", json={"version": 2})
    assert alice.get(url).json()["sheet_data"]["cells"] == {}


def test_comments_are_announced_to_everyone_but_notes_are_not(
    app_instance: FastAPI, login_as: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    alice = login_as("alice@demo.test")
    bob = login_as("bob@demo.test")
    doc_id = _shared_document(alice, "bob@demo.test", "viewer")
    announced: list[int] = []

    def record(user_id: int, payload: dict[str, Any], event: str = "notification") -> None:
        if event == "comments_changed":
            assert payload == {"document_id": doc_id}
            announced.append(user_id)

    monkeypatch.setattr(app_instance.state.notification_hub, "publish", record)
    url = f"/api/documents/{doc_id}/comments"
    alice.post(url, json={"body": "For all"})
    assert sorted(announced) == [1, 2]

    announced.clear()
    bob.post(url, json={"kind": "note", "body": "For me"})
    assert announced == [2]
    assert [item["body"] for item in bob.get(url).json()] == ["For all", "For me"]


def test_demo_accounts_cover_every_access_level(login_as: Any) -> None:
    alice = login_as("alice@demo.test")
    bob = login_as("bob@demo.test")
    carol = login_as("carol@demo.test")

    def roles(person: Any) -> dict[str, str]:
        files = person.get("/api/documents").json()
        return {
            item["title"]: item["current_user_role"] for item in files["owned"] + files["shared"]
        }

    assert roles(bob)["Launch plan"] == "commenter"
    assert roles(bob)["Team budget"] == "editor"
    assert roles(carol)["Launch plan"] == "viewer"
    assert roles(alice)["Writing guide"] == "manager"

    launch = next(
        item for item in alice.get("/api/documents").json()["owned"] if item["title"] == "Launch plan"
    )
    url = f"/api/documents/{launch['id']}"
    content = alice.get(url).json()["content_html"]
    comments = alice.get(f"{url}/comments").json()
    assert {item["kind"] for item in comments} == {"comment", "suggestion", "note"}
    # Each quote must be in the text, or its comment would have no place to appear.
    assert all(item["quote"] in content for item in comments)
    assert len(alice.get(f"{url}/versions").json()) == 2
    # The samples behave like any other file.
    saved = alice.patch(url, json={"content_html": "<p>New</p>", "version": launch["version"]})
    assert saved.status_code == 200
