"""fixed race conditions: one pending join request per user and club

Revision ID: e5b8a2f4c917
Revises: d3a9c51f7e20
Create Date: 2026-11-19 19:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e5b8a2f4c917'
down_revision: Union[str, Sequence[str], None] = 'd3a9c51f7e20'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Duplicates made by parallel sends before this fix: keep the newest pending request, expire the rest.
    op.execute("""
        UPDATE club_join_request r SET status = 'expired'
        WHERE r.status = 'pending'
          AND EXISTS (SELECT 1 FROM club_join_request newer
                      WHERE newer.club_id = r.club_id AND newer.user_id = r.user_id
                        AND newer.status = 'pending' AND newer.id > r.id)
    """)
    op.create_index("uq_join_request_pending", "club_join_request", ["club_id", "user_id"], unique=True,
                    postgresql_where=sa.text("status = 'pending'"))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index("uq_join_request_pending", table_name="club_join_request")
