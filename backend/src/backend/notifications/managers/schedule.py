from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.identity.auth.models.auth import User
from src.backend.notifications.repository.schedule import NotificationScheduleRepository
from src.backend.notifications.schemas.notification import GetNotificationSchedule, UpdateNotificationSchedule
from src.backend.notifications.services.schedule import to_get_schedule


class NotificationScheduleManager:
    """Handles a user's quiet hours and digest delivery time."""

    def __init__(
            self,
            session: AsyncSession
    ):
        self.session = session
        self.schedule_repo = NotificationScheduleRepository(session)

    async def get_schedule(
            self,
            user: User
    ) -> GetNotificationSchedule:
        """Returns the user's schedule, or the defaults if they never set one.

        Args:
            user: Current user.

        Returns:
            GetNotificationSchedule payload.
        """
        return to_get_schedule(await self.schedule_repo.get_by_user(user.id))

    async def update_schedule(
            self,
            user: User,
            request: UpdateNotificationSchedule
    ) -> GetNotificationSchedule:
        """Changes the user's quiet hours and digest delivery time.

        Args:
            user: Current user.
            request: UpdateNotificationSchedule payload; unset fields keep their value.

        Returns:
            The saved schedule.
        """
        schedule = await self.schedule_repo.save(
            user_id=user.id,
            timezone=request.timezone,
            quiet_hours_enabled=request.quiet_hours_enabled,
            quiet_start=request.quiet_start,
            quiet_end=request.quiet_end,
            digest_day=request.digest_day,
            digest_time=request.digest_time,
        )
        await self.session.commit()
        return to_get_schedule(schedule)
