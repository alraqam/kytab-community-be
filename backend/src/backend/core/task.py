import smtplib
from contextlib import asynccontextmanager

from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker

from src.backend.core.settings import settings


@asynccontextmanager
async def task_session():
    """Provides a standalone async SQLAlchemy session for use outside request context (e.g. Celery tasks).

    Yields:
        AsyncSession: Database session backed by a dedicated engine, disposed on exit.
    """
    engine = create_async_engine(settings.ASYNC_DATABASE_URL)
    async_session = async_sessionmaker(bind=engine, expire_on_commit=False)
    async with async_session() as session:
        yield session
    await engine.dispose()


class TransientDeliveryError(Exception):
    """A push/email delivery failed for a reason worth retrying (service down, rate limited)."""


DELIVERY_RETRY = dict(
    autoretry_for=(smtplib.SMTPException, OSError, TransientDeliveryError),
    retry_backoff=60,
    retry_backoff_max=1800,
    retry_jitter=True,
    max_retries=5,
)
