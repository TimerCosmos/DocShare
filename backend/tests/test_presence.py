import asyncio
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
import json
from typing import Any
from uuid import uuid4

from fastapi import FastAPI


@asynccontextmanager
async def open_tab(app: FastAPI, client: Any, tab_id: str) -> AsyncGenerator[Any, None]:
    """Hold a live stream open. Yields a function that returns the next event of a given type."""
    received: asyncio.Queue[str] = asyncio.Queue()
    closing = asyncio.Event()

    async def receive() -> dict[str, Any]:
        await closing.wait()
        return {"type": "http.disconnect"}

    async def send(message: dict[str, Any]) -> None:
        if message["type"] == "http.response.body":
            received.put_nowait(message.get("body", b"").decode())

    cookies = "; ".join(f"{key}={value}" for key, value in client.cookies.items())
    path = "/api/notifications/stream"
    scope = {
        "type": "http",
        "asgi": {"version": "3.0", "spec_version": "2.3"},
        "http_version": "1.1",
        "method": "GET",
        "scheme": "http",
        "path": path,
        "raw_path": path.encode(),
        "query_string": f"client_id={tab_id}".encode(),
        "root_path": "",
        "headers": [(b"cookie", cookies.encode())],
        "client": ("test", 1),
        "server": ("test", 80),
    }

    async def next_event(name: str) -> dict[str, Any]:
        while True:
            text = await asyncio.wait_for(received.get(), timeout=5)
            if f"event: {name}\n" in text:
                return json.loads(text.split("data: ", 1)[1])

    stream = asyncio.create_task(app(scope, receive, send))
    try:
        await next_event("connected")
        yield next_event
    finally:
        closing.set()
        await asyncio.wait_for(stream, timeout=5)


def names(event: dict[str, Any]) -> list[tuple[str, str | None]]:
    return [(person["name"], person["position"]) for person in event["people"]]


def test_people_in_a_document_see_each_other_and_each_save(
    app_instance: FastAPI, login_as: Any
) -> None:
    alice, bob = login_as("alice@demo.test"), login_as("bob@demo.test")
    url = f"/api/documents/{alice.post('/api/documents', json={}).json()['id']}"
    bob_id = alice.post(
        f"{url}/shares", json={"email": "bob@demo.test", "role": "editor"}
    ).json()["user_id"]
    alice_tab, bob_tab = str(uuid4()), str(uuid4())

    async def scenario() -> None:
        async with open_tab(app_instance, alice, alice_tab) as alice_event:
            joined = await asyncio.to_thread(
                alice.put, f"{url}/presence/{alice_tab}", json={"position": None}
            )
            assert joined.json() == {"version": 1}
            assert names(await alice_event("presence")) == [("Alice", None)]

            async with open_tab(app_instance, bob, bob_tab) as bob_event:
                await asyncio.to_thread(
                    bob.put, f"{url}/presence/{bob_tab}", json={"position": "7"}
                )
                everyone = [("Alice", None), ("Bob", "7")]
                assert names(await alice_event("presence")) == everyone
                assert names(await bob_event("presence")) == everyone

                await asyncio.to_thread(
                    bob.patch, url, json={"content_html": "<p>Hi</p>", "version": 1}
                )
                assert (await alice_event("document_saved"))["version"] == 2

            # Bob's tab closed without saying goodbye.
            assert names(await alice_event("presence")) == [("Alice", None)]

            async with open_tab(app_instance, bob, bob_tab):
                await asyncio.to_thread(
                    bob.put, f"{url}/presence/{bob_tab}", json={"position": None}
                )
                assert len((await alice_event("presence"))["people"]) == 2
                # Losing access removes him at once, although his tab is still open.
                await asyncio.to_thread(alice.delete, f"{url}/shares/{bob_id}")
                assert names(await alice_event("presence")) == [("Alice", None)]

    asyncio.run(scenario())


def test_presence_needs_access_and_an_open_tab(app_instance: FastAPI, login_as: Any) -> None:
    alice, bob = login_as("alice@demo.test"), login_as("bob@demo.test")
    url = f"/api/documents/{alice.post('/api/documents', json={}).json()['id']}/presence"
    tab = str(uuid4())
    assert bob.put(f"{url}/{tab}", json={"position": None}).status_code == 404
    assert alice.put(f"{url}/{tab}", json={"position": "<b>"}).status_code == 422
    assert alice.put(f"{url}/not-a-tab", json={"position": None}).status_code == 422
    # Without a live stream nobody would notice this tab closing, so it is not listed.
    assert alice.put(f"{url}/{tab}", json={"position": None}).status_code == 200
    assert app_instance.state.presence_board._tabs == {}
