"""create email deliveries table

Revision ID: 20260415_04
Revises: 20260415_03
Create Date: 2026-04-15 19:03:00
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "20260415_04"
down_revision = "20260415_03"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "email_deliveries",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("outbox_event_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("delivery_key", sa.String(length=255), nullable=False),
        sa.Column(
            "sent_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column("provider", sa.String(length=64), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["outbox_event_id"],
            ["outbox_events.id"],
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_email_deliveries_outbox_event_id",
        "email_deliveries",
        ["outbox_event_id"],
        unique=True,
    )
    op.create_index(
        "ix_email_deliveries_delivery_key",
        "email_deliveries",
        ["delivery_key"],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index("ix_email_deliveries_delivery_key", table_name="email_deliveries")
    op.drop_index("ix_email_deliveries_outbox_event_id", table_name="email_deliveries")
    op.drop_table("email_deliveries")
