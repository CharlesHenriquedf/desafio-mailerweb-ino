from datetime import datetime
from uuid import UUID

from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from app.models.booking import Booking


def create_booking(db: Session, booking: Booking) -> Booking:
    db.add(booking)
    db.flush()
    return booking


def get_booking_by_id(db: Session, booking_id: UUID) -> Booking | None:
    statement = select(Booking).where(Booking.id == booking_id)
    return db.scalar(statement)


def list_bookings(
    db: Session,
    room_id: UUID | None = None,
    status: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
) -> list[Booking]:
    statement: Select[tuple[Booking]] = select(Booking)

    if room_id is not None:
        statement = statement.where(Booking.room_id == room_id)
    if status is not None:
        statement = statement.where(Booking.status == status)
    if date_from is not None:
        statement = statement.where(Booking.start_at >= date_from)
    if date_to is not None:
        statement = statement.where(Booking.end_at <= date_to)

    statement = statement.order_by(Booking.start_at.asc(), Booking.created_at.asc())
    return list(db.scalars(statement))
