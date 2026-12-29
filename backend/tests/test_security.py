import io
from pathlib import Path
from typing import Any
import zipfile

from fastapi.testclient import TestClient
import pytest

from app.main import create_app
from app.services import document_service, import_service
from app.services.login_limiter import MAX_FAILURES


def test_repeated_wrong_passwords_are_blocked_without_locking_out_others(
    client: TestClient,
) -> None:
    def sign_in(password: str, address: str, email: str = "alice@demo.test") -> int:
        return client.post(
            "/api/login",
            json={"email": email, "password": password},
            headers={"X-Forwarded-For": address},
        ).status_code

    for _ in range(MAX_FAILURES):
        assert sign_in("wrong", "203.0.113.5") == 401
    assert sign_in("DemoPass123", "203.0.113.5") == 429
    # Writing the email differently, or inventing an earlier address, does not help.
    assert sign_in("DemoPass123", "198.51.100.1, 203.0.113.5", " ALICE@demo.test") == 429
    # The real owner somewhere else can still sign in.
    assert sign_in("DemoPass123", "203.0.113.99") == 200


def test_every_response_carries_browser_protections(client: TestClient) -> None:
    for path in ("/api/health", "/api/documents", "/api/nothing-here"):
        headers = client.get(path).headers
        assert "script-src 'self';" in headers["content-security-policy"]
        assert headers["x-frame-options"] == "DENY"
        assert headers["x-content-type-options"] == "nosniff"


def test_api_explorer_is_off_in_production(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("JWT_SECRET", "x" * 40)
    app = create_app(database_url=f"sqlite:///{(tmp_path / 'p.sqlite3').as_posix()}")
    assert app.docs_url is None and app.redoc_url is None


def test_oversized_content_is_refused(login_as: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    alice = login_as("alice@demo.test")
    bomb = io.BytesIO()
    with zipfile.ZipFile(bomb, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("word/document.xml", b"0" * (import_service.MAX_UNPACKED_DOCX_BYTES + 1))
    assert len(bomb.getvalue()) < 100_000
    refused = alice.post("/api/documents/import", files={"file": ("a.docx", bomb.getvalue())})
    assert refused.status_code == 413

    monkeypatch.setattr(document_service, "MAX_CONTENT_LENGTH", 100)
    too_long = alice.post("/api/documents", json={"content_html": "<p>" + "a" * 100 + "</p>"})
    assert too_long.status_code == 413
