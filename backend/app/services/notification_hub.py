import asyncio
from dataclasses import dataclass
from typing import Any


@dataclass(eq=False)
class Subscriber:
    loop: asyncio.AbstractEventLoop
    queue: asyncio.Queue[tuple[str, dict[str, Any]]]


class NotificationHub:
    """In-memory pub/sub hub for pushing live notifications to active SSE connections."""

    def __init__(self) -> None:
        self._subscribers: dict[int, set[Subscriber]] = {}

    def subscribe(self, user_id: int) -> Subscriber:
        loop = asyncio.get_running_loop()
        subscriber = Subscriber(loop=loop, queue=asyncio.Queue(maxsize=100))
        self._subscribers.setdefault(user_id, set()).add(subscriber)
        return subscriber

    def unsubscribe(self, user_id: int, subscriber: Subscriber) -> None:
        bucket = self._subscribers.get(user_id)
        if not bucket:
            return
        bucket.discard(subscriber)
        if not bucket:
            self._subscribers.pop(user_id, None)

    def publish(
        self,
        user_id: int,
        payload: dict[str, Any],
        event: str = "notification",
    ) -> None:
        subscribers = list(self._subscribers.get(user_id, ()))
        for subscriber in subscribers:
            if subscriber.loop.is_closed():
                continue

            def _enqueue(
                q: asyncio.Queue[tuple[str, dict[str, Any]]] = subscriber.queue,
            ) -> None:
                try:
                    q.put_nowait((event, payload))
                except asyncio.QueueFull:
                    # Drop oldest item if a client is severely backed up
                    try:
                        q.get_nowait()
                        q.put_nowait((event, payload))
                    except asyncio.QueueEmpty:
                        pass

            subscriber.loop.call_soon_threadsafe(_enqueue)
