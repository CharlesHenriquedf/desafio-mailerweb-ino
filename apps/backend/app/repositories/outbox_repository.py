from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.outbox_event import OutboxEvent


def create_outbox_event(db: Session, outbox_event: OutboxEvent) -> OutboxEvent:
    db.add(outbox_event)
    db.flush()
    return outbox_event


def claim_next_pending_outbox_event(db: Session, *, now: datetime) -> OutboxEvent | None:
    statement = (
        select(OutboxEvent)
        .where(
            OutboxEvent.status == "pending",
            OutboxEvent.available_at <= now,
        )
        .order_by(OutboxEvent.available_at.asc(), OutboxEvent.created_at.asc())
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    return db.scalar(statement)
