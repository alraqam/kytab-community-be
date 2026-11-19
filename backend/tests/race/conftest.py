"""Fixtures for race-condition tests.

The rest of the suite runs inside one rolled-back transaction, which can never show a race. Here
every request gets its own session and connection (like production's get_db), arranged data is
committed, and requests run concurrently with asyncio.gather, so their queries interleave the way
two real users' requests do. After each test every table is truncated, leaving the database empty
for the transactional tests.
"""

import asyncio

import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from src.backend.core.dependencies import get_db
from src.backend.main import app
from tests.conftest import TEST_ASYNC_DB_URL

# How many requests each race fires at once.
RACERS = 6


@pytest_asyncio.fixture
async def race_engine(migrated_db):
    engine = create_async_engine(TEST_ASYNC_DB_URL, poolclass=NullPool)
    try:
        yield engine
    finally:
        async with engine.begin() as conn:
            tables = (await conn.execute(text(
                "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'alembic_version'"
            ))).scalars().all()
            await conn.execute(text(f"TRUNCATE {', '.join(f'\"{t}\"' for t in tables)} RESTART IDENTITY CASCADE"))
        await engine.dispose()


@pytest_asyncio.fixture
async def race_sessions(race_engine):
    return async_sessionmaker(bind=race_engine, expire_on_commit=False)


@pytest_asyncio.fixture
async def seed(race_sessions):
    """Session for arranging data; call `await seed.commit()` before racing."""
    async with race_sessions() as session:
        yield session


@pytest_asyncio.fixture
async def race_client(race_sessions):
    async def own_session_per_request():
        async with race_sessions() as session:
            yield session

    app.dependency_overrides[get_db] = own_session_per_request
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        yield client
    app.dependency_overrides.clear()


class Fresh:
    """Reads results through a new session, so nothing comes from a stale identity map."""

    def __init__(self, sessions):
        self._sessions = sessions

    async def count(self, model, *where) -> int:
        async with self._sessions() as session:
            return await session.scalar(select(func.count()).select_from(model).where(*where))

    async def scalars(self, stmt) -> list:
        async with self._sessions() as session:
            return list(await session.scalars(stmt))


@pytest_asyncio.fixture
async def fresh(race_sessions):
    return Fresh(race_sessions)


async def race(*requests):
    """Fires the request coroutines at the same time and returns their responses."""
    return await asyncio.gather(*requests)


def statuses(responses) -> list[int]:
    return sorted(r.status_code for r in responses)


def successes(responses) -> int:
    return sum(1 for r in responses if r.status_code < 300)
