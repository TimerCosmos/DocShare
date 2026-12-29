import asyncio
from collections.abc import AsyncGenerator
import json
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.dependencies import get_current_user, get_db, get_notification_hub, get_presence_board
from app.models import User
from app.schemas import ClientId, NotificationListResponse, NotificationOut
from app.services import notification_service
from app.services.notification_hub import NotificationHub
from app.services.presence_service import PresenceBoard

router = APIRouter(prefix="/notifications", tags=["notifications"])

HEARTBEAT_INTERVAL_SECONDS = 25.0


@router.get("", response_model=NotificationListResponse)
def list_notifications(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> NotificationListResponse:
    unread_count, items = notification_service.list_notifications(db, current_user)
    return NotificationListResponse(
        unread_count=unread_count,
        items=[notification_service.to_notification_out(item) for item in items],
    )


@router.get("/stream")
async def stream_notifications(
    request: Request,
    client_id: ClientId | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    hub: NotificationHub = Depends(get_notification_hub),
    board: PresenceBoard = Depends(get_presence_board),
) -> StreamingResponse:
    user_id = current_user.id
    # FastAPI only runs get_db's cleanup when the response ends. This response stays open for as
    # long as the tab does, so hand the connection back now or open tabs would drain the pool.
    db.close()
    subscriber = hub.subscribe(user_id, client_id)

    async def event_generator() -> AsyncGenerator[str, None]:
        try:
            yield "retry: 1000\nevent: connected\ndata: {}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    event, payload = await asyncio.wait_for(
                        subscriber.queue.get(),
                        timeout=HEARTBEAT_INTERVAL_SECONDS,
                    )
                    yield f"event: {event}\ndata: {json.dumps(payload)}\n\n"
                except TimeoutError:
                    yield ": keep-alive\n\n"
        except asyncio.CancelledError:
            pass
        finally:
            hub.unsubscribe(user_id, subscriber)
            # A tab that reconnected already has a newer stream, and is still there.
            if client_id and not hub.has_client(user_id, client_id):
                board.leave(user_id, client_id)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/{notification_id}/read", response_model=NotificationOut)
def mark_read(
    notification_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> NotificationOut:
    updated = notification_service.mark_notification_read(db, notification_id, current_user)
    return notification_service.to_notification_out(updated)


@router.post("/read-all", status_code=status.HTTP_204_NO_CONTENT)
def mark_all_read(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    notification_service.mark_all_notifications_read(db, current_user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
