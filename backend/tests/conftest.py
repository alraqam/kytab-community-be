"""Shared pytest fixtures.

Test database: a separate `bookclub_test` database in the compose Postgres
(`docker compose up -d postgres`, exposed on localhost:5433). Override with
TEST_DATABASE_URL (asyncpg URL) if needed.

Environment is prepared BEFORE any application import, because
`src.backend.core.settings` reads env vars at import time.
"""

import os
import re
import time
from contextlib import asynccontextmanager
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

BACKEND_DIR = Path(__file__).resolve().parents[1]

# Production containers run in UTC; make the host timezone irrelevant for the
# suite. Timezone-dependent behaviour gets dedicated tests that set TZ explicitly.
os.environ["TZ"] = "UTC"
time.tzset()


def _derive_test_db_url() -> str:
    """Builds the test DB URL from backend/.env: same credentials, localhost:5433, db bookclub_test."""
    if os.environ.get("TEST_DATABASE_URL"):
        return os.environ["TEST_DATABASE_URL"]
    env_text = (BACKEND_DIR / ".env").read_text()
    match = re.search(r"^ASYNC_DATABASE_URL=(.+)$", env_text, flags=re.M)
    if not match:
        raise RuntimeError("Set TEST_DATABASE_URL or ASYNC_DATABASE_URL in backend/.env")
    url = match.group(1).strip()
    return re.sub(r"@[^/]+/[^/?]+", "@localhost:5433/bookclub_test", url)


TEST_ASYNC_DB_URL = _derive_test_db_url()
TEST_SYNC_DB_URL = TEST_ASYNC_DB_URL.replace("+asyncpg", "+psycopg2")
assert TEST_ASYNC_DB_URL.rsplit("/", 1)[-1].endswith("_test"), (
    "Refusing to run tests against a database whose name does not end with _test"
)

# Real env vars win over the .env file in pydantic-settings and python-dotenv,
# so both the app and alembic/env.py see the test database.
os.environ["ASYNC_DATABASE_URL"] = TEST_ASYNC_DB_URL
os.environ["DATABASE_URL"] = TEST_SYNC_DB_URL

import fakeredis  # noqa: E402
import pytest  # noqa: E402
import pytest_asyncio  # noqa: E402
import respx  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from celery.app.task import Task  # noqa: E402
from httpx import ASGITransport, AsyncClient  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402
from sqlalchemy.exc import InvalidRequestError  # noqa: E402
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine  # noqa: E402
from sqlalchemy.pool import NullPool  # noqa: E402

from src.backend.core.dependencies import get_db  # noqa: E402
from src.backend.core.storage import StorageService  # noqa: E402
from src.backend.main import app  # noqa: E402

from tests import factories  # noqa: E402


# --------------------------------------------------------------------------- #
# Database
# --------------------------------------------------------------------------- #

def alembic_config() -> Config:
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    cfg.set_main_option("sqlalchemy.url", TEST_SYNC_DB_URL)
    return cfg


def reset_schema() -> None:
    """Drops everything in the test database (public schema)."""
    engine = create_engine(TEST_SYNC_DB_URL, poolclass=NullPool)
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE"))
        conn.execute(text("CREATE SCHEMA public"))
    engine.dispose()


@pytest.fixture(scope="session")
def migrated_db():
    """Fresh schema built from Alembic migrations, once per test run.

    Sync on purpose: alembic env.py is sync and must not run inside an event loop.
    """
    reset_schema()
    command.upgrade(alembic_config(), "head")
    yield


@pytest_asyncio.fixture
async def db_session(migrated_db):
    """Session bound to an outer transaction that is rolled back after each test.

    App code calls commit(); with create_savepoint those commits only release
    savepoints, so nothing leaks between tests.
    """
    engine = create_async_engine(TEST_ASYNC_DB_URL, poolclass=NullPool)
    async with engine.connect() as conn:
        outer = await conn.begin()
        session = AsyncSession(
            bind=conn,
            expire_on_commit=False,
            join_transaction_mode="create_savepoint",
        )
        try:
            yield session
        finally:
            await session.close()
            await outer.rollback()
    await engine.dispose()


@pytest_asyncio.fixture
async def client(db_session):
    async def override_get_db():
        # Like production (one session per request, rolled back when the request fails): run
        # each request in a savepoint and undo its uncommitted changes if it raises.
        request_tx = await db_session.begin_nested()
        try:
            yield db_session
        except Exception:
            # Undo the failed request. Rolling back the request savepoint also clears a session
            # broken by a failed flush. If the app already committed (which closes the savepoint),
            # only work done after that commit is left, and the session-level rollback undoes it;
            # rows the test arranged before the request were released by that commit and stay.
            try:
                await request_tx.rollback()
            except InvalidRequestError:
                if db_session.in_transaction():
                    await db_session.rollback()
            raise
        else:
            if request_tx.is_active:
                await request_tx.commit()

    app.dependency_overrides[get_db] = override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


TASK_SESSION_TARGETS = [
    "src.backend.core.task.task_session",
    "src.backend.tasks.invitations.task_session",
    "src.backend.tasks.requests.task_session",
    "src.backend.tasks.delete_account.task_session",
    "src.backend.tasks.event_reminders.task_session",
    "src.backend.tasks.milestones.task_session",
    "src.backend.tasks.digests.task_session",
    "src.backend.tasks.polls.task_session",
]


@pytest.fixture
def task_db(db_session, mocker):
    """Makes Celery task bodies (`task_session()`) use the rolled-back test session."""

    @asynccontextmanager
    async def _task_session():
        yield db_session

    for target in TASK_SESSION_TARGETS:
        mocker.patch(target, _task_session)
    return db_session


# --------------------------------------------------------------------------- #
# External edges (always mocked)
# --------------------------------------------------------------------------- #

class CeleryRecorder:
    """Records Celery task dispatches instead of sending them to a broker."""

    def __init__(self):
        self.calls: list[tuple[str, tuple, dict]] = []

    def named(self, suffix: str) -> list[tuple[tuple, dict]]:
        return [(a, k) for name, a, k in self.calls if name.endswith(suffix)]


@pytest.fixture(autouse=True)
def celery_calls(monkeypatch):
    recorder = CeleryRecorder()

    def fake_apply_async(self, args=None, kwargs=None, **options):
        recorder.calls.append((self.name, tuple(args or ()), dict(kwargs or {})))
        return MagicMock(id="test-task-id")

    monkeypatch.setattr(Task, "apply_async", fake_apply_async)
    return recorder


EMAIL_TARGETS = [
    "src.backend.core.services._send_email_sync",
    "src.backend.identity.auth.services.email._send_email_sync",
    "src.backend.clubs.club_membership.services.email._send_email_sync",
    "src.backend.notifications.services.email._send_email_sync",
]


@pytest.fixture(autouse=True)
def sent_emails(mocker):
    """One shared mock for every SMTP entry point."""
    sender = MagicMock(name="send_email_sync")
    for target in EMAIL_TARGETS:
        mocker.patch(target, sender)
    return sender


@pytest.fixture(autouse=True)
def web_push(mocker):
    return mocker.patch("src.backend.notifications.services.push.webpush")


@pytest.fixture(autouse=True)
def storage(mocker):
    """S3 uploads/deletes are mocked; presigned URLs are signed locally (no network)."""
    upload = mocker.patch.object(StorageService, "upload", new_callable=AsyncMock)
    delete = mocker.patch.object(StorageService, "delete", new_callable=AsyncMock)
    return MagicMock(upload=upload, delete=delete)


REDIS_TARGETS = [
    "src.backend.core.redis.redis_client",
    "src.backend.core.rate_limit.redis_client",
    "src.backend.identity.auth.services.oauth.redis_client",
    "src.backend.identity.auth.managers.two_factor.redis_client",
    "src.backend.catalog.books.services.external_catalog.redis_client",
]


@pytest.fixture(autouse=True)
def fake_redis(mocker):
    """A fresh in-memory Redis per test (new event loop per test, so no shared client)."""
    client = fakeredis.FakeAsyncRedis(decode_responses=True)
    for target in REDIS_TARGETS:
        mocker.patch(target, client)
    return client


@pytest.fixture(autouse=True)
def block_outbound_http():
    """Any real outbound httpx call fails unless a test adds a respx route."""
    with respx.mock(assert_all_called=False) as router:
        yield router


# --------------------------------------------------------------------------- #
# Users and clubs
# --------------------------------------------------------------------------- #

@pytest_asyncio.fixture
async def user(db_session):
    return await factories.make_user(db_session)


@pytest_asyncio.fixture
async def other_user(db_session):
    return await factories.make_user(db_session)


@pytest_asyncio.fixture
async def admin(db_session):
    return await factories.make_user(db_session, role="admin")


@pytest_asyncio.fixture
async def platform_moderator(db_session):
    return await factories.make_user(db_session, role="moderator")


@pytest_asyncio.fixture
async def librarian(db_session):
    return await factories.make_user(db_session, role="librarian")


@pytest.fixture
def auth_headers(user):
    return factories.auth_headers(user)


@pytest_asyncio.fixture
async def club_setup(db_session):
    """A public club with an owner, a club moderator, a plain member and an outsider."""
    return await factories.make_club_setup(db_session)
