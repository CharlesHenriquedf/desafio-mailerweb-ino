from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.room import Room


def create_room(db: Session, room: Room) -> Room:
    db.add(room)
    db.flush()
    return room


def get_room_by_id(db: Session, room_id: UUID) -> Room | None:
    statement = select(Room).where(Room.id == room_id)
    return db.scalar(statement)


def get_room_by_name(db: Session, name: str) -> Room | None:
    statement = select(Room).where(Room.name == name)
    return db.scalar(statement)


def list_rooms(db: Session) -> list[Room]:
    statement = select(Room).order_by(Room.name.asc())
    return list(db.scalars(statement))
