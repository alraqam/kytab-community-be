"""added_club_join_settings

Revision ID: 9a9693966d92
Revises: 7c4e2a9b1f30
Create Date: 2026-11-17 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '9a9693966d92'
down_revision: Union[str, Sequence[str], None] = '7c4e2a9b1f30'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('clubs', sa.Column('join_question', sa.String(length=300), nullable=True))
    op.add_column('clubs', sa.Column('members_can_invite', sa.Boolean(), nullable=False, server_default=sa.true()))
    op.add_column('club_join_request', sa.Column('answer', sa.String(length=1000), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('club_join_request', 'answer')
    op.drop_column('clubs', 'members_can_invite')
    op.drop_column('clubs', 'join_question')
