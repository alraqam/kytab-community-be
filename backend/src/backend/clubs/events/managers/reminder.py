from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.clubs.club_membership.permissions.membership import is_club_member
from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.events.models.event import ClubEvent
from src.backend.clubs.events.repository.reminder import EventReminderRepository
from src.backend.clubs.events.schemas.event import SetEventReminder, GetEventReminder
from src.backend.identity.auth.models.auth import User
from src.backend.identity.users.managers.user import UserManager
from src.backend.notifications.managers.notification import NotificationManager
from src.backend.notifications.schemas.notification import NotificationCategory, NotificationObjectType
from src.backend.notifications.messages import NotificationKind


class EventReminderManager:
    """Handles members' personal reminders before club events."""

    def __init__(
            self,
            session: AsyncSession
    ):
        """
        Args:
            session: Async SQLAlchemy session.
        """
        self.session = session
        self.reminder_repo = EventReminderRepository(session)
        self.user_manager = UserManager(session)
        self.notification_manager = NotificationManager(session)

    async def get_reminder(
            self,
            user: User,
            club: Club,
            event: ClubEvent,
    ) -> GetEventReminder:
        """Returns the current member's reminder for an event.

        Args:
            user: Club member.
            club: Club the event belongs to.
            event: ClubEvent instance.

        Returns:
            GetEventReminder; minutes_before is None when no reminder is set.

        Raises:
            NotClubMemberError: When the user is not a member of a public club.
            ClubAccessDeniedError: When the user is not a member of a private or secret club.
        """
        await is_club_member(club, user, self.session)
        reminder = await self.reminder_repo.get_user_reminder(event.id, user.id)
        return GetEventReminder(event_id=event.id, minutes_before=reminder.minutes_before if reminder else None)

    async def set_reminder(
            self,
            user: User,
            club: Club,
            event: ClubEvent,
            request: SetEventReminder,
    ) -> GetEventReminder:
        """Sets or turns off the current member's reminder for an event.

        Args:
            user: Club member.
            club: Club the event belongs to.
            event: ClubEvent instance.
            request: SetEventReminder payload; minutes_before None turns the reminder off.

        Returns:
            The member's reminder after the change.

        Raises:
            NotClubMemberError: When the user is not a member of a public club.
            ClubAccessDeniedError: When the user is not a member of a private or secret club.
        """
        await is_club_member(club, user, self.session)

        if request.minutes_before is None:
            reminder = await self.reminder_repo.get_user_reminder(event.id, user.id)
            if reminder:
                await self.reminder_repo.delete_reminder(reminder)
        else:
            await self.reminder_repo.set_reminder(event.id, user.id, request.minutes_before)
        await self.session.commit()
        return GetEventReminder(event_id=event.id, minutes_before=request.minutes_before)

    async def send_due_reminders(self) -> None:
        """Notifies every member whose reminder time has come, once per reminder."""
        now = datetime.now(timezone.utc)
        for reminder, event in await self.reminder_repo.get_due_reminders(now):
            user = await self.user_manager.get_user_by_id(reminder.user_id)
            if user:
                await self.notification_manager.notify(
                    user,
                    category=NotificationCategory.event_reminder,
                    kind=NotificationKind.event_starts_soon,
                    params={"event": event.title, "minutes": reminder.minutes_before},
                    object_type=NotificationObjectType.event,
                    object_id=event.id,
                    club_id=event.club_id,
                )
            await self.reminder_repo.mark_sent(reminder, now)
        await self.session.commit()
