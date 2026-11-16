"""added_user_has_password

Revision ID: 7c4e2a9b1f30
Revises: 13e24e3fddb0
Create Date: 2026-11-16 13:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '7c4e2a9b1f30'
down_revision: Union[str, Sequence[str], None] = '13e24e3fddb0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('users', sa.Column('has_password', sa.Boolean(), nullable=False, server_default=sa.true()))

    # Backfill: accounts created through Google/Apple got a random password. They are the
    # OAuth-linked users whose account was created at the same moment as the link
    # (an existing account linked later keeps the password its owner chose).
    op.execute(
        "UPDATE users SET has_password = FALSE "
        "FROM oauth_accounts "
        "WHERE oauth_accounts.user_id = users.id "
        "AND oauth_accounts.created_at - users.created_at < INTERVAL '1 minute'"
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('users', 'has_password')
