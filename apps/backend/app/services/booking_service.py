from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.booking import Booking
from app.models.outbox_event import OutboxEvent
from app.models.room import Room
from app.models.user import User
from app.repositories.booking_repository import (
    create_booking as persist_booking,
    get_booking_by_id,
    get_overlapping_booking,
    list_bookings as fetch_bookings,
)
from app.repositories.outbox_repository import create_outbox_event
from app.repositories.room_repository import get_room_by_id, lock_room_by_id, lock_rooms_by_ids
from app.schemas.booking import BookingCreateRequest, BookingUpdateRequest

BOOKING_STATUS_ACTIVE = "active"
BOOKING_STATUS_CANCELED = "canceled"
OUTBOX_STATUS_PENDING = "pending"
OUTBOX_EVENT_CREATED = "BOOKING_CREATED"
OUTBOX_EVENT_UPDATED = "BOOKING_UPDATED"
OUTBOX_EVENT_CANCELED = "BOOKING_CANCELED"
BOOKING_CONFLICT_DETAIL = "An active booking already exists for this room and time range"


def _get_booking_or_404(db: Session, booking_id: UUID, *, for_update: bool = False) -> Booking:
    booking = get_booking_by_id(db, booking_id, for_update=for_update)
    if booking is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")
    return booking


def _serialize_datetime(value: datetime) -> str:
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _rollback_and_raise(db: Session, exc: Exception) -> None:
    db.rollback()
    raise exc


def _booking_conflict_error(room_id: UUID) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={
            "code": "BOOKING_CONFLICT",
            "message": BOOKING_CONFLICT_DETAIL,
            "details": {"room_id": str(room_id)},
        },
    )


def _lock_target_room_or_404(db: Session, room_id: UUID) -> Room:
    room = lock_room_by_id(db, room_id)
    if room is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found")
    return room


def _lock_rooms_for_update(
    db: Session,
    *,
    current_room_id: UUID,
    target_room_id: UUID,
) -> Room:
    # mesma sala
    if current_room_id == target_room_id:
        return _lock_target_room_or_404(db, target_room_id)

    room_ids = sorted([current_room_id, target_room_id], key=str)
    locked_rooms = {room.id: room for room in lock_rooms_by_ids(db, room_ids)}
    target_room = locked_rooms.get(target_room_id)
    if target_room is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found")
    return target_room


def _raise_if_booking_conflicts(
    db: Session,
    *,
    room_id: UUID,
    start_at: datetime,
    end_at: datetime,
    exclude_booking_id: UUID | None = None,
) -> None:
    conflict = get_overlapping_booking(
        db,
        room_id=room_id,
        start_at=start_at,
        end_at=end_at,
        exclude_booking_id=exclude_booking_id,
    )
    if conflict is not None:
        raise _booking_conflict_error(room_id)


def _create_booking_outbox_event(
    db: Session,
    *,
    booking: Booking,
    room: Room,
    current_user: User,
    event_type: str,
    event_time: datetime,
) -> OutboxEvent:
    payload = {
        "booking_id": str(booking.id),
        "event_type": event_type,
        "title": booking.title,
        "room": {
            "id": str(room.id),
            "name": room.name,
        },
        "start_at": _serialize_datetime(booking.start_at),
        "end_at": _serialize_datetime(booking.end_at),
        "participants": list(booking.participants),
        "triggered_by": {
            "user_id": str(current_user.id),
            "email": current_user.email,
        },
    }
    # evento pendente
    outbox_event = OutboxEvent(
        aggregate_type="booking",
        aggregate_id=booking.id,
        event_type=event_type,
        payload=payload,
        status=OUTBOX_STATUS_PENDING,
        attempts=0,
        max_attempts=5,
        available_at=event_time,
        dedupe_key=f"booking:{booking.id}:{event_type}:{event_time.isoformat()}",
    )
    return create_outbox_event(db, outbox_event)


def create_booking(db: Session, payload: BookingCreateRequest, current_user: User) -> Booking:
    event_time = datetime.now(UTC)
    booking = Booking(
        title=payload.title,
        room_id=payload.room_id,
        user_id=current_user.id,
        start_at=payload.start_at,
        end_at=payload.end_at,
        status=BOOKING_STATUS_ACTIVE,
        participants=payload.participants,
    )

    try:
        room = _lock_target_room_or_404(db, payload.room_id)
        # conflito de horario
        _raise_if_booking_conflicts(
            db,
            room_id=payload.room_id,
            start_at=payload.start_at,
            end_at=payload.end_at,
        )
        persist_booking(db, booking)
        _create_booking_outbox_event(
            db,
            booking=booking,
            room=room,
            current_user=current_user,
            event_type=OUTBOX_EVENT_CREATED,
            event_time=event_time,
        )
        db.commit()
    except HTTPException as exc:
        _rollback_and_raise(db, exc)
    except Exception as exc:
        _rollback_and_raise(db, exc)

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
    current_user: User,
) -> Booking:
    event_time = datetime.now(UTC)

    try:
        booking = _get_booking_or_404(db, booking_id, for_update=True)
        if booking.status == BOOKING_STATUS_CANCELED:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Canceled bookings cannot be updated",
            )

        target_room = _lock_rooms_for_update(
            db,
            current_room_id=booking.room_id,
            target_room_id=payload.room_id,
        )
        _raise_if_booking_conflicts(
            db,
            room_id=payload.room_id,
            start_at=payload.start_at,
            end_at=payload.end_at,
            exclude_booking_id=booking.id,
        )

        booking.title = payload.title
        booking.room_id = payload.room_id
        booking.start_at = payload.start_at
        booking.end_at = payload.end_at
        booking.participants = payload.participants

        _create_booking_outbox_event(
            db,
            booking=booking,
            room=target_room,
            current_user=current_user,
            event_type=OUTBOX_EVENT_UPDATED,
            event_time=event_time,
        )
        db.commit()
    except HTTPException as exc:
        _rollback_and_raise(db, exc)
    except Exception as exc:
        _rollback_and_raise(db, exc)

    db.refresh(booking)
    return booking


def cancel_booking(db: Session, booking_id: UUID, current_user: User) -> Booking:
    event_time = datetime.now(UTC)

    try:
        booking = _get_booking_or_404(db, booking_id, for_update=True)
        if booking.status == BOOKING_STATUS_CANCELED:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Booking already canceled",
            )

        room = get_room_by_id(db, booking.room_id)
        if room is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found")

        # cancelamento logico
        booking.status = BOOKING_STATUS_CANCELED
        booking.canceled_at = event_time

        _create_booking_outbox_event(
            db,
            booking=booking,
            room=room,
            current_user=current_user,
            event_type=OUTBOX_EVENT_CANCELED,
            event_time=event_time,
        )
        db.commit()
    except HTTPException as exc:
        _rollback_and_raise(db, exc)
    except Exception as exc:
        _rollback_and_raise(db, exc)

    db.refresh(booking)
    return booking
