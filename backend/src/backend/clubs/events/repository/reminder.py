from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import select, and_, update
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.clubs.events.models.event import EventReminder, ClubEvent


@dataclass
class EventReminderRepository:
    """Data access layer for EventReminder model operations."""

    session: AsyncSession

    async def get_user_reminder(
            self,
            event_id: int,
            user_id: int,
    ) -> EventReminder | None:
        """Fetches a user's reminder for an event.

        Args:
            event_id: ID of the event.
            user_id: ID of the user.

        Returns:
            EventReminder instance if set, None otherwise.
        """
        stmt = select(EventReminder).where(
            and_(
                EventReminder.event_id == event_id,
                EventReminder.user_id == user_id,
            ))
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def set_reminder(
            self,
            event_id: int,
            user_id: int,
            minutes_before: int,
    ) -> EventReminder:
        """Creates or updates a user's reminder for an event, so it fires again at the new time.

        Args:
            event_id: ID of the event.
            user_id: ID of the user.
            minutes_before: Minutes before the event start to remind.

        Returns:
            The created or updated EventReminder instance.
        """
        reminder = await self.get_user_reminder(event_id, user_id)
        if reminder is None:
            reminder = EventReminder(event_id=event_id, user_id=user_id, minutes_before=minutes_before)
        else:
            reminder.minutes_before = minutes_before
            reminder.sent_at = None
        self.session.add(reminder)
        await self.session.flush()
        return reminder

    async def delete_reminder(
            self,
            reminder: EventReminder,
    ) -> None:
        """Deletes a reminder.

        Args:
            reminder: EventReminder instance to delete.
        """
        await self.session.delete(reminder)
        await self.session.flush()

    async def reset_event_reminders(
            self,
            event_id: int,
    ) -> None:
        """Marks all reminders of an event as not sent, e.g. after its start time changed.

        Args:
            event_id: ID of the event.
        """
        await self.session.execute(
            update(EventReminder).where(EventReminder.event_id == event_id).values(sent_at=None)
        )
        await self.session.flush()

    async def get_due_reminders(
            self,
            now: datetime,
    ) -> list[tuple[EventReminder, ClubEvent]]:
        """Returns unsent reminders whose time has come, for events that have not started yet.

        Args:
            now: Current time (timezone-aware).

        Returns:
            List of (EventReminder, ClubEvent) pairs.
        """
        stmt = (
            select(EventReminder, ClubEvent)
            .join(ClubEvent, ClubEvent.id == EventReminder.event_id)
            .where(
                and_(
                    EventReminder.sent_at.is_(None),
                    ClubEvent.start_at > now,
                    ClubEvent.start_at - EventReminder.minutes_before * timedelta(minutes=1) <= now,
                ))
        )
        result = await self.session.execute(stmt)
        return [(row[0], row[1]) for row in result.all()]

    async def mark_sent(
            self,
            reminder: EventReminder,
            now: datetime,
    ) -> None:
        """Marks a reminder as sent.

        Args:
            reminder: EventReminder instance that was sent.
            now: Time it was sent.
        """
        reminder.sent_at = now
        self.session.add(reminder)
        await self.session.flush()
