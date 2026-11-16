"""added_poll_nominations

Revision ID: 9b5e0edebf67
Revises: 6f8feb7d8307
Create Date: 2026-11-17 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '9b5e0edebf67'
down_revision: Union[str, Sequence[str], None] = '6f8feb7d8307'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('poll_nominations',
    sa.Column('poll_id', sa.BigInteger(), nullable=False),
    sa.Column('work_id', sa.BigInteger(), nullable=False),
    sa.Column('nominated_by_id', sa.BigInteger(), nullable=False),
    sa.Column('status', sa.String(length=20), nullable=False, server_default='pending'),
    sa.Column('candidate_id', sa.BigInteger(), nullable=True),
    sa.Column('id', sa.BigInteger(), autoincrement=True, nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=True),
    sa.Column('updated_at', sa.DateTime(), nullable=True),
    sa.ForeignKeyConstraint(['poll_id'], ['voting_polls.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['work_id'], ['works.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['nominated_by_id'], ['users.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['candidate_id'], ['poll_candidates.id'], ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('poll_id', 'work_id', name='poll_nomination_work_id')
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('poll_nominations')
