"""fixed catalog integrity: edition delete keeps shelf items, unique genre slugs, catalog search

Revision ID: d3a9c51f7e20
Revises: c7d41e9a2b60
Create Date: 2026-11-19 15:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = 'd3a9c51f7e20'
down_revision: Union[str, Sequence[str], None] = 'c7d41e9a2b60'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# Search key for catalog search (FR-CAT-03): lower case, Uzbek/Russian Cyrillic transliterated to Uzbek
# Latin, accents and apostrophes (o', g', ʻ, ’) removed, everything else collapsed to single spaces.
# Both the stored text and the query go through it, so "Ўткан кунлар", "O‘tkan kunlar" and
# "otkan kunlar" all match. pg_trgm then tolerates typos.
SEARCH_NORM_SQL = r"""
CREATE OR REPLACE FUNCTION kd_search_norm(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $func$
    SELECT btrim(regexp_replace(
        public.unaccent('public.unaccent'::regdictionary,
            translate(
                replace(replace(replace(replace(replace(replace(replace(replace(replace(
                    lower(value),
                    'щ', 'sh'), 'ш', 'sh'), 'ч', 'ch'), 'ю', 'yu'), 'я', 'ya'), 'ё', 'yo'), 'ж', 'j'), 'ц', 'ts'), 'х', 'x'),
                'абвгдезийклмнопрстуфыэўқғҳъьʻʼ’‘`''',
                'abvgdeziyklmnoprstufieoqgh'
            )
        ),
        '[^a-z0-9]+', ' ', 'g'
    ))
$func$
"""


def upgrade() -> None:
    """Upgrade schema."""
    # Deleting an edition must not remove the book (and its reading progress) from shelves.
    op.drop_constraint("shelf_items_edition_id_fkey", "shelf_items", type_="foreignkey")
    op.create_foreign_key("shelf_items_edition_id_fkey", "shelf_items", "editions", ["edition_id"], ["id"],
                          ondelete="SET NULL")

    # Submitted books are added only when a librarian approves them. Pending submissions made by the
    # old code already created a book on the submitter's shelf: remove it unless someone else uses it.
    op.execute("""
        DELETE FROM works w
        USING librarian_submission s
        WHERE s.status = 'pending' AND s.resulting_work_id = w.id
          AND NOT EXISTS (SELECT 1 FROM shelf_items si JOIN shelves sh ON sh.id = si.shelf_id
                          WHERE si.work_id = w.id AND sh.user_id IS DISTINCT FROM s.submitted_by_id)
          AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.work_id = w.id AND r.user_id IS DISTINCT FROM s.submitted_by_id)
          AND NOT EXISTS (SELECT 1 FROM reading_sessions rs WHERE rs.work_id = w.id)
          AND NOT EXISTS (SELECT 1 FROM poll_candidates pc WHERE pc.work_id = w.id)
          AND NOT EXISTS (SELECT 1 FROM poll_nominations pn WHERE pn.work_id = w.id)
    """)

    op.execute("CREATE EXTENSION IF NOT EXISTS unaccent")
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    op.execute(SEARCH_NORM_SQL)

    # One genre per slug: fold duplicates into the oldest one, then enforce it.
    op.execute("""
        CREATE TEMP TABLE genre_keep ON COMMIT DROP AS
        SELECT g.id AS dup_id, k.keep_id
        FROM genres g
        JOIN (SELECT slug, min(id) AS keep_id FROM genres GROUP BY slug HAVING count(*) > 1) k
          ON k.slug = g.slug AND g.id <> k.keep_id
    """)
    op.execute("""
        DELETE FROM work_genre wg USING genre_keep gk
        WHERE wg.genre_id = gk.dup_id
          AND EXISTS (SELECT 1 FROM work_genre t WHERE t.work_id = wg.work_id AND t.genre_id = gk.keep_id)
    """)
    op.execute("UPDATE work_genre wg SET genre_id = gk.keep_id FROM genre_keep gk WHERE wg.genre_id = gk.dup_id")
    op.execute("DELETE FROM genres g USING genre_keep gk WHERE g.id = gk.dup_id")
    op.create_index("uq_genres_slug", "genres", ["slug"], unique=True)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index("uq_genres_slug", table_name="genres")
    op.execute("DROP FUNCTION IF EXISTS kd_search_norm(text)")
    op.drop_constraint("shelf_items_edition_id_fkey", "shelf_items", type_="foreignkey")
    op.create_foreign_key("shelf_items_edition_id_fkey", "shelf_items", "editions", ["edition_id"], ["id"],
                          ondelete="CASCADE")
