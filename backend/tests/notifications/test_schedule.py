"""Quiet hours and digest timing (pure functions, timezone-aware)."""

from datetime import datetime, timezone

import pytest
from pydantic import ValidationError

from src.backend.notifications.schemas.notification import (
    DigestFrequency,
    GetNotificationSchedule,
    UpdateNotificationSchedule,
)
from src.backend.notifications.services.schedule import (
    DEFAULT_SCHEDULE,
    is_digest_due,
    is_quiet_now,
    local_now,
    to_get_schedule,
)

pytestmark = pytest.mark.unit


def _schedule(**overrides) -> GetNotificationSchedule:
    data = dict(
        timezone="Asia/Tashkent",  # UTC+5, no DST
        quiet_hours_enabled=True,
        quiet_start="22:00",
        quiet_end="08:00",
        digest_day=0,
        digest_time="08:00",
    )
    data.update(overrides)
    return GetNotificationSchedule(**data)


def utc(h, m=0, day=17):
    # 2026-11-17 is a Tuesday
    return datetime(2026, 11, day, h, m, tzinfo=timezone.utc)


def test_to_get_schedule_without_stored_row_returns_defaults():
    assert to_get_schedule(None) == DEFAULT_SCHEDULE
    assert DEFAULT_SCHEDULE.quiet_hours_enabled is False


def test_local_now_converts_to_user_timezone():
    assert local_now(_schedule(), utc(19)).hour == 0  # 19:00 UTC = 00:00 Tashkent


# --- quiet hours --------------------------------------------------------------- #

def test_is_quiet_now_when_disabled_is_false_even_inside_window():
    assert is_quiet_now(_schedule(quiet_hours_enabled=False), utc(18)) is False  # 23:00 local


@pytest.mark.parametrize(
    "now_utc, expected",
    [
        (utc(16, 59), False),  # 21:59 local
        (utc(17, 0), True),    # 22:00 local: start is inclusive
        (utc(19, 0), True),    # 00:00 local: across midnight
        (utc(2, 59), True),    # 07:59 local
        (utc(3, 0), False),    # 08:00 local: end is exclusive
        (utc(7, 0), False),    # 12:00 local
    ],
)
def test_is_quiet_now_overnight_window(now_utc, expected):
    assert is_quiet_now(_schedule(), now_utc) is expected


@pytest.mark.parametrize(
    "now_utc, expected",
    [
        (utc(7, 59), False),  # 12:59 local
        (utc(8, 0), True),    # 13:00 local
        (utc(9, 59), True),   # 14:59 local
        (utc(10, 0), False),  # 15:00 local
    ],
)
def test_is_quiet_now_same_day_window(now_utc, expected):
    schedule = _schedule(quiet_start="13:00", quiet_end="15:00")

    assert is_quiet_now(schedule, now_utc) is expected


def test_is_quiet_now_when_start_equals_end_is_never_quiet():
    schedule = _schedule(quiet_start="22:00", quiet_end="22:00")

    assert not any(is_quiet_now(schedule, utc(h)) for h in range(24))


def test_is_quiet_now_respects_dst_timezone():
    # New York: 22:00 local is 03:00 UTC in winter (EST, UTC-5).
    schedule = _schedule(timezone="America/New_York")

    assert is_quiet_now(schedule, datetime(2026, 1, 15, 3, 0, tzinfo=timezone.utc)) is True
    assert is_quiet_now(schedule, datetime(2026, 1, 15, 2, 59, tzinfo=timezone.utc)) is False


# --- digests ------------------------------------------------------------------- #

@pytest.mark.parametrize(
    "now_utc, expected",
    [
        (utc(2), False),  # 07:00 local
        (utc(3), True),   # 08:00 local
        (utc(8), False),  # 13:00 local: right hour in UTC terms is irrelevant
    ],
)
def test_daily_digest_due_only_in_local_digest_hour(now_utc, expected):
    assert is_digest_due(_schedule(), DigestFrequency.daily, now_utc) is expected


def test_weekly_digest_due_only_on_local_digest_day():
    schedule = _schedule(digest_day=1, digest_time="08:00")  # Tuesday

    assert is_digest_due(schedule, DigestFrequency.weekly, utc(3, day=17)) is True   # Tue 08:00 local
    assert is_digest_due(schedule, DigestFrequency.weekly, utc(3, day=18)) is False  # Wed


def test_weekly_digest_uses_local_day_not_utc_day():
    # Monday 00:00 in Tashkent is still Sunday 19:00 in UTC.
    schedule = _schedule(digest_day=0, digest_time="00:00")
    sunday_19_utc = datetime(2026, 11, 15, 19, 0, tzinfo=timezone.utc)

    assert is_digest_due(schedule, DigestFrequency.weekly, sunday_19_utc) is True


def test_digest_with_minutes_is_due_in_that_hour():
    schedule = _schedule(digest_time="08:30")

    assert is_digest_due(schedule, DigestFrequency.daily, utc(3, 0)) is True


# --- update payload validation ------------------------------------------------- #

@pytest.mark.parametrize("field, value", [
    ("quiet_start", "24:00"),
    ("quiet_start", "7:00"),
    ("quiet_end", "08:60"),
    ("digest_time", "noon"),
    ("digest_day", 7),
    ("digest_day", -1),
    ("timezone", "Mars/Olympus"),
    ("timezone", "x" * 65),
])
def test_update_schedule_rejects_invalid_values(field, value):
    with pytest.raises(ValidationError):
        UpdateNotificationSchedule(**{field: value})


def test_update_schedule_accepts_valid_partial_payload():
    payload = UpdateNotificationSchedule(timezone="Europe/Moscow", quiet_start="23:30")

    assert payload.model_dump(exclude_unset=True) == {"timezone": "Europe/Moscow", "quiet_start": "23:30"}
