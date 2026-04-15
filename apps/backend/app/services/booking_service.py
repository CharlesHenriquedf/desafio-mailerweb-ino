from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.booking import Booking
from app.models.user import User
from app.repositories.booking_repository import (
    create_booking as persist_booking,
    get_booking_by_id,
    list_bookings as fetch_bookings,
)
from app.repositories.room_repository import get_room_by_id
from app.schemas.booking import BookingCreateRequest, BookingUpdateRequest

BOOKING_STATUS_ACTIVE = "active"
BOOKING_STATUS_CANCELED = "canceled"


def _get_booking_or_404(db: Session, booking_id: UUID) -> Booking:
    booking = get_booking_by_id(db, booking_id)
    if booking is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")
    return booking


def _ensure_room_exists(db: Session, room_id: UUID) -> None:
    if get_room_by_id(db, room_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found")


def create_booking(db: Session, payload: BookingCreateRequest, current_user: User) -> Booking:
    _ensure_room_exists(db, payload.room_id)

    booking = Booking(
        title=payload.title,
        room_id=payload.room_id,
        user_id=current_user.id,
        start_at=payload.start_at,
        end_at=payload.end_at,
        status=BOOKING_STATUS_ACTIVE,
        participants=payload.participants,
    )

    persist_booking(db, booking)
    db.commit()
    db.refresh(booking)
    return booking


def list_bookings(
    db: Session,
    room_id: UUID | None = None,
    status_filter: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
) -> list[Booking]:
    return fetch_bookings(
        db=db,
        room_id=room_id,
        status=status_filter,
        date_from=date_from,
        date_to=date_to,
    )


def get_booking(db: Session, booking_id: UUID) -> Booking:
    return _get_booking_or_404(db, booking_id)


def update_booking(
    db: Session,
    booking_id: UUID,
    payload: BookingUpdateRequest,
) -> Booking:
    booking = _get_booking_or_404(db, booking_id)
    if booking.status == BOOKING_STATUS_CANCELED:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Canceled bookings cannot be updated",
        )

    _ensure_room_exists(db, payload.room_id)

    booking.title = payload.title
    booking.room_id = payload.room_id
    booking.start_at = payload.start_at
    booking.end_at = payload.end_at
    booking.participants = payload.participants

    db.commit()
    db.refresh(booking)
    return booking


def cancel_booking(db: Session, booking_id: UUID) -> Booking:
    booking = _get_booking_or_404(db, booking_id)
    if booking.status == BOOKING_STATUS_CANCELED:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Booking already canceled",
        )

    booking.status = BOOKING_STATUS_CANCELED
    booking.canceled_at = datetime.now(UTC)

    db.commit()
    db.refresh(booking)
    return booking
