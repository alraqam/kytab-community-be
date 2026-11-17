from datetime import datetime, timezone

from sqlalchemy import BigInteger, Column, DateTime
from sqlalchemy.orm import DeclarativeBase


def _utcnow() -> datetime:
    """Current time as a timezone-aware UTC datetime."""
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    """SQLAlchemy declarative base for all ORM models."""


class IntIdMixin:
    """Mixin that adds a BigInteger auto-increment primary key column `id`."""

    id = Column(BigInteger, primary_key=True, autoincrement=True)

class TimeActionMixin:
    """Mixin that adds `created_at` and `updated_at` timestamp columns."""

    created_at = Column(DateTime(timezone=True), default=_utcnow)
    updated_at = Column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)