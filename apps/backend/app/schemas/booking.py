from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, field_validator, model_validator

MIN_BOOKING_DURATION = timedelta(minutes=15)
MAX_BOOKING_DURATION = timedelta(hours=8)
BookingStatus = Literal["active", "canceled"]


def ensure_timezone(value: datetime) -> datetime:
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError("datetime must include timezone")
    return value.astimezone(UTC)


class BookingWriteRequest(BaseModel):
    title: str
    room_id: UUID
    start_at: datetime
    end_at: datetime
    participants: list[EmailStr]

    @field_validator("title")
    @classmethod
    def normalize_title(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("title must not be empty")
        return normalized

    @field_validator("start_at", "end_at")
    @classmethod
    def normalize_datetime(cls, value: datetime) -> datetime:
        return ensure_timezone(value)

    @field_validator("participants")
    @classmethod
    def normalize_participants(cls, value: list[EmailStr]) -> list[str]:
        normalized: list[str] = []
        seen: set[str] = set()

        for item in value:
            email = str(item).strip().lower()
            if email and email not in seen:
                normalized.append(email)
                seen.add(email)

        if not normalized:
            raise ValueError("participants must not be empty")

        return normalized

    @model_validator(mode="after")
    def validate_range(self) -> "BookingWriteRequest":
        if self.start_at >= self.end_at:
            raise ValueError("start_at must be before end_at")

        duration = self.end_at - self.start_at
        if duration < MIN_BOOKING_DURATION:
            raise ValueError("booking duration must be at least 15 minutes")
        if duration > MAX_BOOKING_DURATION:
            raise ValueError("booking duration must be at most 8 hours")

        return self


class BookingCreateRequest(BookingWriteRequest):
    pass


class BookingUpdateRequest(BookingWriteRequest):
    pass


class BookingListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    room_id: UUID
    user_id: UUID
    start_at: datetime
    end_at: datetime
    status: BookingStatus
    participants: list[str]


class BookingResponse(BookingListItem):
    created_at: datetime
    updated_at: datetime
    canceled_at: datetime | None


class BookingCancelResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    status: BookingStatus
    canceled_at: datetime | None
