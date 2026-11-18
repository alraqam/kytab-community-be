"""Time helpers: every incoming datetime is normalized to UTC.

Clients should send an offset ("2026-12-01T10:00:00+05:00"); a value without one is read as UTC
rather than rejected, so it can be compared with timezone-aware times without a TypeError.
"""

from datetime import datetime, timezone
from typing import Annotated
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import AfterValidator


def as_utc(value: datetime) -> datetime:
    """Returns the moment as a timezone-aware UTC datetime (a naive value is taken as UTC).

    Args:
        value: Datetime with or without tzinfo.

    Returns:
        Aware datetime in UTC.
    """
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def as_naive_utc(value: datetime) -> datetime:
    """Converts a moment to naive UTC, for columns stored without a time zone.

    Args:
        value: Datetime with or without tzinfo (naive is taken as UTC).

    Returns:
        Naive datetime holding the UTC wall time.
    """
    return as_utc(value).replace(tzinfo=None)


def utcnow_naive() -> datetime:
    """Current time as naive UTC, to compare with columns stored without a time zone."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def ensure_known_timezone(value: str | None) -> str | None:
    """Validates an IANA time zone name (e.g. "Asia/Tashkent"); for pydantic field validators.

    Args:
        value: Time zone name, or None.

    Returns:
        The same value.

    Raises:
        ValueError: When the name is not a known time zone.
    """
    if value is not None:
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError("Unknown time zone")
    return value


# Pydantic field type: any incoming datetime, normalized to aware UTC.
UtcDatetime = Annotated[datetime, AfterValidator(as_utc)]
