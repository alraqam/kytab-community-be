"""added notification kind and params: texts rendered per language from a message catalog

Revision ID: a8d4e6f2c153
Revises: f3c7d1a9b264
Create Date: 2026-11-20 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'a8d4e6f2c153'
down_revision: Union[str, Sequence[str], None] = 'f3c7d1a9b264'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Existing rows keep kind = NULL: the frontend shows their stored title as before.
    op.add_column("notifications", sa.Column("kind", sa.String(length=50), nullable=True))
    op.add_column("notifications", sa.Column("params", postgresql.JSONB(astext_type=sa.Text()), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column("notifications", "params")
    op.drop_column("notifications", "kind")
