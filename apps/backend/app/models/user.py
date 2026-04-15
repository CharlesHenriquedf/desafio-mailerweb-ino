from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, EmailMixin, TimestampMixin, UUIDPrimaryKeyMixin


class User(UUIDPrimaryKeyMixin, TimestampMixin, EmailMixin, Base):
    __tablename__ = "users"

    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
