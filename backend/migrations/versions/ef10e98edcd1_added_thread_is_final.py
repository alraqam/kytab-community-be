"""added_thread_is_final

Revision ID: ef10e98edcd1
Revises: 06e72a02d73d
Create Date: 2026-11-17 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'ef10e98edcd1'
down_revision: Union[str, Sequence[str], None] = '06e72a02d73d'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('threads', sa.Column('is_final', sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('threads', 'is_final')
