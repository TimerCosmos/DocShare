from collections.abc import Iterable
from dataclasses import dataclass
from threading import Lock
from uuid import UUID

from app.services.notification_hub import NotificationHub


@dataclass(frozen=True)
class OpenTab:
    document_id: UUID
    user_id: int
    name: str
    # A text offset in a document, or a cell name in a sheet. None until the person starts working.
    position: str | None


class PresenceBoard:
    """Knows which browser tab has which document open.

    A tab is listed only while its notification stream is connected, so a closed or crashed tab
    disappears without timers or database writes. Like the hub, this lives in one process.
    """

    def __init__(self, hub: NotificationHub) -> None:
        self._hub = hub
        self._lock = Lock()
        self._tabs: dict[tuple[int, str], OpenTab] = {}

    def place(self, client_id: str, tab: OpenTab) -> None:
        key = (tab.user_id, client_id)
        with self._lock:
            if not self._hub.has_client(tab.user_id, client_id):
                return
            previous = self._tabs.pop(key, None)
            # Added again at the end, so a person's latest activity comes last.
            self._tabs[key] = tab
        if previous and previous.document_id != tab.document_id:
            self._announce(previous.document_id)
        self._announce(tab.document_id)

    def leave(self, user_id: int, client_id: str, document_id: UUID | None = None) -> None:
        with self._lock:
            tab = self._tabs.get((user_id, client_id))
            if tab is None or (document_id is not None and tab.document_id != document_id):
                return
            del self._tabs[(user_id, client_id)]
        self._announce(tab.document_id)

    def remove_user(self, document_id: UUID, user_id: int) -> None:
        """For someone who has lost access."""
        with self._lock:
            keys = [
                key
                for key, tab in self._tabs.items()
                if tab.document_id == document_id and tab.user_id == user_id
            ]
            for key in keys:
                del self._tabs[key]
        if keys:
            self._announce(document_id)

    def announce_save(self, document_id: UUID, version: int) -> None:
        """Tell everyone with the document open that there is a newer version."""
        self._publish(
            self._in_document(document_id),
            {"document_id": str(document_id), "version": version},
            event="document_saved",
        )

    def _in_document(self, document_id: UUID) -> list[OpenTab]:
        with self._lock:
            return [tab for tab in self._tabs.values() if tab.document_id == document_id]

    def _announce(self, document_id: UUID) -> None:
        tabs = self._in_document(document_id)
        people = [
            {"user_id": tab.user_id, "name": tab.name, "position": tab.position} for tab in tabs
        ]
        self._publish(tabs, {"document_id": str(document_id), "people": people}, event="presence")

    def _publish(self, tabs: Iterable[OpenTab], payload: dict[str, object], *, event: str) -> None:
        for user_id in {tab.user_id for tab in tabs}:
            self._hub.publish(user_id, payload, event=event)
