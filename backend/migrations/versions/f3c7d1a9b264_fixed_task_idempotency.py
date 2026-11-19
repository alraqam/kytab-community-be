"""fixed task idempotency: sent markers for event and milestone notices

Revision ID: f3c7d1a9b264
Revises: e5b8a2f4c917
Create Date: 2026-11-19 21:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f3c7d1a9b264'
down_revision: Union[str, Sequence[str], None] = 'e5b8a2f4c917'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Daily tasks record what they announced, so a redelivered or repeated run never notifies twice.
    op.add_column("events", sa.Column("club_reminder_sent_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("milestones", sa.Column("opened_notice_sent_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("milestones", sa.Column("ending_notice_sent_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column("milestones", "ending_notice_sent_at")
    op.drop_column("milestones", "opened_notice_sent_at")
    op.drop_column("events", "club_reminder_sent_at")
