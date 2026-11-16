"""added_voting_poll_title

Revision ID: 553041239935
Revises: 53d1a83da95e
Create Date: 2026-11-16 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '553041239935'
down_revision: Union[str, Sequence[str], None] = '53d1a83da95e'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('voting_polls', sa.Column('title', sa.String(length=100), nullable=True))
    op.add_column('voting_polls', sa.Column('description', sa.String(length=300), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('voting_polls', 'description')
    op.drop_column('voting_polls', 'title')
