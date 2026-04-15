from datetime import datetime
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, String, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, UUIDPrimaryKeyMixin


class EmailDelivery(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "email_deliveries"

    outbox_event_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("outbox_events.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    delivery_key: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    sent_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    provider: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
