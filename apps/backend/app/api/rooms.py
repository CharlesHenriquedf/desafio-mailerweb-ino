from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.db import get_db
from app.models.user import User
from app.schemas.room import RoomCreateRequest, RoomListItem, RoomResponse
from app.services.room_service import create_room, get_room, list_rooms

router = APIRouter(prefix="/rooms", tags=["rooms"])


@router.post("", response_model=RoomResponse, status_code=status.HTTP_201_CREATED)
def create_room_endpoint(
    payload: RoomCreateRequest,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> RoomResponse:
    room = create_room(db, payload)
    return RoomResponse.model_validate(room)


@router.get("", response_model=list[RoomListItem], status_code=status.HTTP_200_OK)
def list_rooms_endpoint(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> list[RoomListItem]:
    return [RoomListItem.model_validate(room) for room in list_rooms(db)]


@router.get("/{room_id}", response_model=RoomResponse, status_code=status.HTTP_200_OK)
def get_room_endpoint(
    room_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> RoomResponse:
    room = get_room(db, room_id)
    return RoomResponse.model_validate(room)
