from sqlalchemy.orm import Session

from app.models.outbox_event import OutboxEvent


def create_outbox_event(db: Session, outbox_event: OutboxEvent) -> OutboxEvent:
    db.add(outbox_event)
    db.flush()
    return outbox_event
