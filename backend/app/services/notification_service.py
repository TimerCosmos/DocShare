from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session, joinedload

from app.models import Document, Notification, User, utc_now
from app.schemas import NotificationOut
from app.services.notification_hub import NotificationHub
from app.timestamps import as_utc

ROLE_LABELS = {
    "viewer": "Viewer",
    "commenter": "Commenter",
    "editor": "Editor",
    "manager": "Manager",
}


def to_notification_out(notification: Notification) -> NotificationOut:
    return NotificationOut(
        id=notification.id,
        type=notification.type,
        document_id=notification.document_id,
        document_title=notification.document_title,
        actor_name=notification.actor.name if notification.actor else None,
        message=notification.message,
        is_read=notification.is_read,
        created_at=as_utc(notification.created_at),
    )


def create_notification(
    db: Session,
    *,
    recipient: User,
    actor: User,
    document: Document,
    notification_type: str,
    message: str,
    hub: NotificationHub | None = None,
) -> Notification:
    notification = Notification(
        recipient_id=recipient.id,
        actor_id=actor.id,
        document_id=document.id,
        type=notification_type,
        document_title=document.title,
        message=message[:320],
        is_read=False,
        created_at=utc_now(),
    )
    db.add(notification)
    db.commit()

    saved = db.scalar(
        select(Notification)
        .options(joinedload(Notification.actor))
        .where(Notification.id == notification.id)
    )
    assert saved is not None

    if hub is not None:
        hub.publish(recipient.id, to_notification_out(saved).model_dump(mode="json"))

    return saved


def create_share_notification(
    db: Session,
    *,
    recipient: User,
    actor: User,
    document: Document,
    role: str,
    notification_type: str = "document_shared",
    hub: NotificationHub | None = None,
) -> Notification:
    role_label = ROLE_LABELS.get(role, role.capitalize())
    if notification_type == "role_updated":
        message = f'{actor.name} updated your access on "{document.title}" to {role_label}.'
    else:
        message = f'{actor.name} shared "{document.title}" with you as {role_label}.'
    return create_notification(
        db,
        recipient=recipient,
        actor=actor,
        document=document,
        notification_type=notification_type,
        message=message,
        hub=hub,
    )


def list_notifications(
    db: Session,
    user: User,
    *,
    limit: int = 30,
) -> tuple[int, list[Notification]]:
    unread_count = (
        db.scalar(
            select(func.count(Notification.id)).where(
                Notification.recipient_id == user.id,
                Notification.is_read.is_(False),
            )
        )
        or 0
    )
    items = list(
        db.scalars(
            select(Notification)
            .options(joinedload(Notification.actor))
            .where(Notification.recipient_id == user.id)
            .order_by(Notification.created_at.desc())
            .limit(limit)
        ).all()
    )
    return unread_count, items


def mark_notification_read(
    db: Session,
    notification_id: UUID,
    user: User,
) -> Notification:
    notification = db.scalar(
        select(Notification)
        .options(joinedload(Notification.actor))
        .where(
            Notification.id == notification_id,
            Notification.recipient_id == user.id,
        )
    )
    if notification is None:
        raise HTTPException(status_code=404, detail="Notification not found.")

    if not notification.is_read:
        notification.is_read = True
        db.add(notification)
        db.commit()
        db.refresh(notification)

    return notification


def mark_all_notifications_read(db: Session, user: User) -> None:
    db.execute(
        update(Notification)
        .where(Notification.recipient_id == user.id, Notification.is_read.is_(False))
        .values(is_read=True)
    )
    db.commit()
