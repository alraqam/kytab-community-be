"""Migration chain checks on the test database.

Run last-ish by name; they leave the database at `head` so other tests still work.
"""

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine
from sqlalchemy.pool import NullPool

import src.backend.core.all_models  # noqa: F401  (registers every model on Base.metadata)
from src.backend.core.models import Base
from tests.conftest import TEST_SYNC_DB_URL, alembic_config, reset_schema

pytestmark = [pytest.mark.integration, pytest.mark.slow]


def test_migrations_have_single_head():
    heads = ScriptDirectory.from_config(alembic_config()).get_heads()

    assert len(heads) == 1, f"Multiple alembic heads: {heads}"


_REVISIONS = list(reversed(list(ScriptDirectory.from_config(alembic_config()).walk_revisions())))


def _revision_param(rev):
    return pytest.param(rev, id=f"{rev.revision}-{rev.doc}")


def test_full_chain_downgrade_to_base(migrated_db):
    cfg = alembic_config()
    try:
        command.downgrade(cfg, "base")
        command.upgrade(cfg, "head")
    finally:
        reset_schema()
        command.upgrade(cfg, "head")


@pytest.fixture(scope="module")
def restore_head_after_steps(migrated_db):
    """The step tests leave the schema at some revision; rebuild `head` once at the end."""
    yield
    reset_schema()
    command.upgrade(alembic_config(), "head")


@pytest.mark.parametrize("revision", [_revision_param(r) for r in _REVISIONS])
def test_migration_step_downgrades_and_reupgrades(restore_head_after_steps, revision):
    """Each revision on its own: upgrade to it, downgrade one step, upgrade again.

    Revisions run oldest first, so each test only climbs one step from the previous one's state.
    """
    cfg = alembic_config()
    down = revision.down_revision or "base"
    down = down if isinstance(down, str) else down[0]
    try:
        command.upgrade(cfg, revision.revision)
    except Exception:
        reset_schema()  # schema is ahead (first step) or a previous step failed midway: start clean
        command.upgrade(cfg, revision.revision)
    command.downgrade(cfg, down)
    command.upgrade(cfg, revision.revision)


def _schema_diff():
    engine = create_engine(TEST_SYNC_DB_URL, poolclass=NullPool)
    with engine.connect() as conn:
        ctx = MigrationContext.configure(conn, opts={"compare_type": True})
        diff = compare_metadata(ctx, Base.metadata)
    engine.dispose()
    return diff


def test_models_match_migrated_schema(migrated_db):
    """Same as `alembic check`: models and migrations must not drift."""
    diff = _schema_diff()

    assert diff == [], "Model/migration drift:\n" + "\n".join(map(str, diff))
