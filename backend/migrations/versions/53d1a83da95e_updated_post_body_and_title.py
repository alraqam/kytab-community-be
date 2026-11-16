"""updated_post_body_and_title

Revision ID: 53d1a83da95e
Revises: 5d2a8c1e9f47
Create Date: 2026-11-16 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '53d1a83da95e'
down_revision: Union[str, Sequence[str], None] = '5d2a8c1e9f47'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.alter_column('posts', 'body', existing_type=sa.String(length=512), type_=sa.String(length=2048), existing_nullable=False)
    op.alter_column('posts', 'title', existing_type=sa.String(length=100), nullable=True)


def downgrade() -> None:
    """Downgrade schema."""
    op.execute("UPDATE posts SET title = '' WHERE title IS NULL")
    op.alter_column('posts', 'title', existing_type=sa.String(length=100), nullable=False)
    op.execute("UPDATE posts SET body = LEFT(body, 512) WHERE LENGTH(body) > 512")
    op.alter_column('posts', 'body', existing_type=sa.String(length=2048), type_=sa.String(length=512), existing_nullable=False)
