from uuid import UUID

from sqlalchemy import Select, select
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


def lock_room_by_id(db: Session, room_id: UUID) -> Room | None:
    statement = select(Room).where(Room.id == room_id).with_for_update()
    return db.scalar(statement)


def lock_rooms_by_ids(db: Session, room_ids: list[UUID]) -> list[Room]:
    statement: Select[tuple[Room]] = (
        select(Room)
        .where(Room.id.in_(room_ids))
        .order_by(Room.id.asc())
        .with_for_update()
    )
    return list(db.scalars(statement))


def list_rooms(db: Session) -> list[Room]:
    statement = select(Room).order_by(Room.name.asc())
    return list(db.scalars(statement))
