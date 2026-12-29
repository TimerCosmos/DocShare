from collections.abc import Generator
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest

from app.main import create_app

DEMO_PASSWORD = "DemoPass123"


class AuthenticatedClient:
    """Isolated cookie-jar TestClient wrapper that attaches X-CSRF-Token on mutating calls."""

    def __init__(self, app: FastAPI) -> None:
        self._client = TestClient(app)
        self.csrf_token: str | None = None

    def close(self) -> None:
        self._client.close()

    @property
    def cookies(self) -> Any:
        return self._client.cookies

    def _with_csrf(self, kwargs: dict[str, Any]) -> dict[str, Any]:
        headers = dict(kwargs.pop("headers", {}) or {})
        if self.csrf_token and "X-CSRF-Token" not in headers:
            headers["X-CSRF-Token"] = self.csrf_token
        kwargs["headers"] = headers
        return kwargs

    def get(self, url: str, **kwargs: Any) -> Any:
        return self._client.get(url, **kwargs)

    def post(self, url: str, **kwargs: Any) -> Any:
        return self._client.post(url, **self._with_csrf(kwargs))

    def put(self, url: str, **kwargs: Any) -> Any:
        return self._client.put(url, **self._with_csrf(kwargs))

    def patch(self, url: str, **kwargs: Any) -> Any:
        return self._client.patch(url, **self._with_csrf(kwargs))

    def delete(self, url: str, **kwargs: Any) -> Any:
        return self._client.delete(url, **self._with_csrf(kwargs))

    def raw_post(self, url: str, **kwargs: Any) -> Any:
        return self._client.post(url, **kwargs)

    def raw_patch(self, url: str, **kwargs: Any) -> Any:
        return self._client.patch(url, **kwargs)

    def raw_delete(self, url: str, **kwargs: Any) -> Any:
        return self._client.delete(url, **kwargs)

    def login(self, email: str, password: str = DEMO_PASSWORD) -> Any:
        response = self._client.post("/api/login", json={"email": email, "password": password})
        if response.status_code == 200:
            self.csrf_token = response.json()["csrf_token"]
        return response

    def register(self, name: str, email: str, password: str) -> Any:
        response = self._client.post(
            "/api/register",
            json={"name": name, "email": email, "password": password},
        )
        if response.status_code == 201:
            self.csrf_token = response.json()["csrf_token"]
        return response


@pytest.fixture()
def app_instance(tmp_path: Path) -> Generator[FastAPI, None, None]:
    db_file = tmp_path / "test_docshare.sqlite3"
    app = create_app(database_url=f"sqlite:///{db_file.as_posix()}")
    # Trigger lifespan once to create tables & seed data
    with TestClient(app):
        yield app


@pytest.fixture()
def client(app_instance: FastAPI) -> Generator[TestClient, None, None]:
    with TestClient(app_instance) as test_client:
        yield test_client


@pytest.fixture()
def login_as(app_instance: FastAPI) -> Generator[Any, None, None]:
    created: list[AuthenticatedClient] = []

    def _factory(email: str, password: str = DEMO_PASSWORD) -> AuthenticatedClient:
        session_client = AuthenticatedClient(app_instance)
        created.append(session_client)
        response = session_client.login(email, password)
        assert response.status_code == 200, response.text
        return session_client

    yield _factory

    for item in created:
        item.close()
