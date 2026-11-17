from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from src.backend.notifications.models.notification import NotificationSchedule
from src.backend.notifications.schemas.notification import DigestFrequency, GetNotificationSchedule

DEFAULT_TIMEZONE = "Asia/Tashkent"
DEFAULT_SCHEDULE = GetNotificationSchedule(
    timezone=DEFAULT_TIMEZONE,
    quiet_hours_enabled=False,
    quiet_start="22:00",
    quiet_end="08:00",
    digest_day=0,
    digest_time="08:00",
)


def to_get_schedule(schedule: NotificationSchedule | None) -> GetNotificationSchedule:
    """Builds the schedule response, using the defaults for users who never set one.

    Args:
        schedule: Stored schedule, or None.

    Returns:
        GetNotificationSchedule payload.
    """
    if schedule is None:
        return DEFAULT_SCHEDULE
    return GetNotificationSchedule.model_validate(schedule, from_attributes=True)


def _minutes(value: str) -> int:
    hours, minutes = value.split(":")
    return int(hours) * 60 + int(minutes)


def local_now(schedule: GetNotificationSchedule, now: datetime | None = None) -> datetime:
    """Returns the current time in the schedule's time zone.

    Args:
        schedule: The user's schedule.
        now: Current moment (timezone-aware); defaults to now.

    Returns:
        Local datetime.
    """
    return (now or datetime.now(timezone.utc)).astimezone(ZoneInfo(schedule.timezone))


def is_quiet_now(schedule: GetNotificationSchedule, now: datetime | None = None) -> bool:
    """Checks whether it is currently inside the user's quiet hours.

    Args:
        schedule: The user's schedule.
        now: Current moment (timezone-aware); defaults to now.

    Returns:
        True during quiet hours; the window may cross midnight.
    """
    if not schedule.quiet_hours_enabled:
        return False
    local = local_now(schedule, now)
    current = local.hour * 60 + local.minute
    start, end = _minutes(schedule.quiet_start), _minutes(schedule.quiet_end)
    if start == end:
        return False
    if start < end:
        return start <= current < end
    return current >= start or current < end


def is_digest_due(schedule: GetNotificationSchedule, frequency: DigestFrequency, now: datetime | None = None) -> bool:
    """Checks whether the user's digest should go out in the current hour.

    Daily digests go out every day in the hour of `digest_time`; weekly digests also need `digest_day`.

    Args:
        schedule: The user's schedule.
        frequency: Digest frequency being sent.
        now: Current moment (timezone-aware); defaults to now.

    Returns:
        True if the digest is due now.
    """
    local = local_now(schedule, now)
    if local.hour != _minutes(schedule.digest_time) // 60:
        return False
    return frequency != DigestFrequency.weekly or local.weekday() == schedule.digest_day
