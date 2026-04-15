from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.room import Room
from app.repositories.room_repository import (
    create_room as persist_room,
    get_room_by_id,
    get_room_by_name,
    list_rooms as fetch_rooms,
)
from app.schemas.room import RoomCreateRequest


def create_room(db: Session, payload: RoomCreateRequest) -> Room:
    if get_room_by_name(db, payload.name) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Room name already exists")

    room = Room(name=payload.name, capacity=payload.capacity)

    try:
        persist_room(db, room)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Room name already exists") from exc

    db.refresh(room)
    return room


def list_rooms(db: Session) -> list[Room]:
    return fetch_rooms(db)


def get_room(db: Session, room_id: UUID) -> Room:
    room = get_room_by_id(db, room_id)
    if room is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found")
    return room
