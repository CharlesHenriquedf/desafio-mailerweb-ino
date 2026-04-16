from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.email_delivery import EmailDelivery


def create_email_delivery(db: Session, email_delivery: EmailDelivery) -> EmailDelivery:
    db.add(email_delivery)
    db.flush()
    return email_delivery


def get_email_delivery_by_event_id(db: Session, outbox_event_id: UUID) -> EmailDelivery | None:
    statement = select(EmailDelivery).where(EmailDelivery.outbox_event_id == outbox_event_id)
    return db.scalar(statement)
