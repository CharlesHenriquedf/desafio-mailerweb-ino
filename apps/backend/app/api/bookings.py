from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.db import get_db
from app.models.user import User
from app.schemas.booking import (
    BookingCancelResponse,
    BookingCreateRequest,
    BookingListItem,
    BookingResponse,
    BookingUpdateRequest,
)
from app.services.booking_service import (
    cancel_booking,
    create_booking,
    get_booking,
    list_bookings,
    update_booking,
)

router = APIRouter(prefix="/bookings", tags=["bookings"])


@router.post("", response_model=BookingResponse, status_code=status.HTTP_201_CREATED)
def create_booking_endpoint(
    payload: BookingCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> BookingResponse:
    booking = create_booking(db, payload, current_user)
    return BookingResponse.model_validate(booking)


# lista com filtros
@router.get("", response_model=list[BookingListItem], status_code=status.HTTP_200_OK)
def list_bookings_endpoint(
    room_id: UUID | None = None,
    status_filter: Literal["active", "canceled"] | None = Query(default=None, alias="status"),
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> list[BookingListItem]:
    bookings = list_bookings(
        db=db,
        room_id=room_id,
        status_filter=status_filter,
        date_from=date_from,
        date_to=date_to,
    )
    return [BookingListItem.model_validate(booking) for booking in bookings]


@router.get("/{booking_id}", response_model=BookingResponse, status_code=status.HTTP_200_OK)
def get_booking_endpoint(
    booking_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> BookingResponse:
    booking = get_booking(db, booking_id)
    return BookingResponse.model_validate(booking)


@router.put("/{booking_id}", response_model=BookingResponse, status_code=status.HTTP_200_OK)
def update_booking_endpoint(
    booking_id: UUID,
    payload: BookingUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> BookingResponse:
    booking = update_booking(db, booking_id, payload, current_user)
    return BookingResponse.model_validate(booking)


@router.post(
    "/{booking_id}/cancel",
    response_model=BookingCancelResponse,
    status_code=status.HTTP_200_OK,
)
def cancel_booking_endpoint(
    booking_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> BookingCancelResponse:
    booking = cancel_booking(db, booking_id, current_user)
    return BookingCancelResponse.model_validate(booking)
