"""added works.languages; two-letter language codes for imported books; plain-text descriptions

Revision ID: c7f2a8e4d311
Revises: b5e1c7d9a204
Create Date: 2026-11-26 14:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from src.backend.catalog.books.services.description import clean_description


# revision identifiers, used by Alembic.
revision: str = 'c7f2a8e4d311'
down_revision: Union[str, Sequence[str], None] = 'b5e1c7d9a204'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Codes Open Library imports stored before (the search's language setting): the catalog uses ISO 639-1.
OLD_CODES = {"eng": "en", "rus": "ru", "uzb": "uz", "tur": "tr", "ger": "de", "fre": "fr", "spa": "es",
             "por": "pt", "pol": "pl", "ara": "ar", "per": "fa"}


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column("works", sa.Column("languages", postgresql.ARRAY(sa.String(length=10)), nullable=True))

    for old, new in OLD_CODES.items():
        op.execute(sa.text("UPDATE works SET primary_language = :new WHERE primary_language = :old").bindparams(old=old, new=new))
        op.execute(sa.text("UPDATE editions SET language = :new WHERE language = :old").bindparams(old=old, new=new))

    # Markdown links and "Contains:" lists from Open Library, HTML from Google Books.
    conn = op.get_bind()
    rows = conn.execute(sa.text(
        r"SELECT id, description FROM works WHERE description ~ '\]\(|<[a-zA-Z/][^>]*>|&[a-z]+;|^\s*-{3,}\s*$|\*\S'"
    )).fetchall()
    for work_id, description in rows:
        cleaned = clean_description(description)
        if cleaned != description:
            conn.execute(sa.text("UPDATE works SET description = :d WHERE id = :id"), {"d": cleaned, "id": work_id})


def downgrade() -> None:
    """Downgrade schema. Language codes and descriptions are not restored."""
    op.drop_column("works", "languages")
