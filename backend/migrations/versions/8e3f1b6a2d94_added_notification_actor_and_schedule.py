"""added_notification_actor_and_schedule

Revision ID: 8e3f1b6a2d94
Revises: 4d7b9e2c1a83
Create Date: 2026-11-17 18:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '8e3f1b6a2d94'
down_revision: Union[str, Sequence[str], None] = '4d7b9e2c1a83'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('notifications', sa.Column('actor_id', sa.BigInteger(), nullable=True))
    op.create_foreign_key(
        'fk_notifications_actor_id_users',
        'notifications', 'users',
        ['actor_id'], ['id'],
        ondelete='SET NULL',
    )
    op.create_table('notification_schedules',
    sa.Column('user_id', sa.BigInteger(), nullable=False),
    sa.Column('timezone', sa.String(length=64), nullable=False, server_default='Asia/Tashkent'),
    sa.Column('quiet_hours_enabled', sa.Boolean(), nullable=False, server_default=sa.false()),
    sa.Column('quiet_start', sa.String(length=5), nullable=False, server_default='22:00'),
    sa.Column('quiet_end', sa.String(length=5), nullable=False, server_default='08:00'),
    sa.Column('digest_day', sa.Integer(), nullable=False, server_default='0'),
    sa.Column('digest_time', sa.String(length=5), nullable=False, server_default='08:00'),
    sa.Column('id', sa.BigInteger(), autoincrement=True, nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=True),
    sa.Column('updated_at', sa.DateTime(), nullable=True),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('user_id')
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('notification_schedules')
    op.drop_constraint('fk_notifications_actor_id_users', 'notifications', type_='foreignkey')
    op.drop_column('notifications', 'actor_id')
