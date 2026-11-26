"""added works.external_popularity (Open Library readers) and an index on editions.isbn

Revision ID: b5e1c7d9a204
Revises: a8d4e6f2c153
Create Date: 2026-11-25 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b5e1c7d9a204'
down_revision: Union[str, Sequence[str], None] = 'a8d4e6f2c153'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Existing works start at 0 and get their value the next time a search meets them on Open Library.
    op.add_column("works", sa.Column("external_popularity", sa.Integer(), server_default="0", nullable=False))
    # Open Library search imports look editions up by ISBN in batches.
    op.create_index("ix_editions_isbn", "editions", ["isbn"])


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index("ix_editions_isbn", table_name="editions")
    op.drop_column("works", "external_popularity")
