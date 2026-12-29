from threading import Lock
import time

from fastapi import HTTPException

MAX_FAILURES = 10
WINDOW_SECONDS = 15 * 60
MAX_TRACKED = 10_000


class LoginLimiter:
    """Slows down password guessing.

    Failures are counted per address and email together, so nobody can lock another person out.
    Kept in memory, which is enough while the app runs as one instance.
    """

    def __init__(self) -> None:
        self._lock = Lock()
        self._failures: dict[tuple[str, str], list[float]] = {}

    def check(self, address: str, email: str) -> None:
        with self._lock:
            recent = self._recent((address, email))
        if len(recent) >= MAX_FAILURES:
            raise HTTPException(
                status_code=429,
                detail="Too many failed attempts. Please wait 15 minutes and try again.",
            )

    def record_failure(self, address: str, email: str) -> None:
        key = (address, email)
        with self._lock:
            recent = self._recent(key)
            self._failures.pop(key, None)
            if len(self._failures) >= MAX_TRACKED:
                # Forget the oldest entry, so that made-up emails cannot fill the memory.
                del self._failures[next(iter(self._failures))]
            self._failures[key] = [*recent, time.monotonic()]

    def clear(self, address: str, email: str) -> None:
        with self._lock:
            self._failures.pop((address, email), None)

    def _recent(self, key: tuple[str, str]) -> list[float]:
        since = time.monotonic() - WINDOW_SECONDS
        return [moment for moment in self._failures.get(key, ()) if moment > since]
