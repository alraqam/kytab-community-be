from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.notifications.models.notification import NotificationSchedule


@dataclass
class NotificationScheduleRepository:
    """Data-access layer for users' quiet hours and digest schedules."""

    session: AsyncSession

    async def get_by_user(
            self,
            user_id: int
    ) -> NotificationSchedule | None:
        """Fetches a user's schedule.

        Args:
            user_id: ID of the user.

        Returns:
            NotificationSchedule instance, or None if the user never set one.
        """
        result = await self.session.execute(select(NotificationSchedule).where(NotificationSchedule.user_id == user_id))
        return result.scalar_one_or_none()

    async def save(
            self,
            user_id: int,
            timezone: str | None = None,
            quiet_hours_enabled: bool | None = None,
            quiet_start: str | None = None,
            quiet_end: str | None = None,
            digest_day: int | None = None,
            digest_time: str | None = None,
    ) -> NotificationSchedule:
        """Creates or updates a user's schedule, skipping unset fields.

        Args:
            user_id: ID of the user.
            timezone: IANA time zone name, or None to leave unchanged.
            quiet_hours_enabled: Whether quiet hours are on, or None to leave unchanged.
            quiet_start: Start of quiet hours ("HH:MM"), or None to leave unchanged.
            quiet_end: End of quiet hours ("HH:MM"), or None to leave unchanged.
            digest_day: Weekly digest day (0 = Monday), or None to leave unchanged.
            digest_time: Digest time ("HH:MM"), or None to leave unchanged.

        Returns:
            The saved NotificationSchedule instance.
        """
        schedule = await self.get_by_user(user_id)
        if schedule is None:
            schedule = NotificationSchedule(user_id=user_id)
        updates = {
            "timezone": timezone,
            "quiet_hours_enabled": quiet_hours_enabled,
            "quiet_start": quiet_start,
            "quiet_end": quiet_end,
            "digest_day": digest_day,
            "digest_time": digest_time,
        }
        for field, value in updates.items():
            if value is not None:
                setattr(schedule, field, value)
        self.session.add(schedule)
        await self.session.flush()
        return schedule
