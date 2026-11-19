from datetime import datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from src.backend.core.task import task_session
from src.backend.clubs.club_membership.managers.membership import ClubMembershipManager
from src.backend.clubs.events.managers.event import ClubEventManager
from src.backend.clubs.events.managers.reminder import EventReminderManager
from src.backend.identity.users.managers.user import UserManager
from src.backend.notifications.managers.notification import NotificationManager
from src.backend.notifications.schemas.notification import NotificationCategory, NotificationObjectType
from src.backend.celery_app import celery_app
from src.backend.notifications.messages import NotificationKind

CLUB_REMINDER_DAYS = 3


def _local_start(event) -> str:
    """The event's start as "YYYY-MM-DD HH:MM" in the event's own time zone."""
    try:
        zone = ZoneInfo(event.timezone)
    except (ZoneInfoNotFoundError, ValueError):
        zone = timezone.utc
    return event.start_at.astimezone(zone).strftime("%Y-%m-%d %H:%M")


async def _send_event_reminders():
    """Notifies the members of active clubs about events starting in 3 days (in the event's time zone).

    Each event is announced once: it is marked before notifying, so a repeated or redelivered run
    skips it.
    """
    now = datetime.now(timezone.utc)

    async with task_session() as session:
        event_manager = ClubEventManager(session)
        membership_manager = ClubMembershipManager(session)
        notification_manager = NotificationManager(session)
        user_manager = UserManager(session)

        events = await event_manager.get_events_for_club_reminder(now, CLUB_REMINDER_DAYS)
        for event in events:
            await event_manager.mark_club_reminder_sent(event, now)
            members = await membership_manager.get_club_members(event.club)
            recipients = [
                await user_manager.get_user_by_id(member.user_id)
                for member in members
            ]

            await notification_manager.notify_many(
                recipients,
                category=NotificationCategory.event_reminder,
                kind=NotificationKind.event_in_days,
                params={"club": event.club.name, "event": event.title, "days": CLUB_REMINDER_DAYS, "start": _local_start(event)},
                object_type=NotificationObjectType.event,
                object_id=event.id,
                club_id=event.club.id,
            )
        await session.commit()

@celery_app.task
def send_event_reminders():
    """Celery task that sends reminder notifications for events happening in 3 days."""
    import asyncio
    asyncio.run(_send_event_reminders())


async def _send_personal_event_reminders():
    """Sends members' personal event reminders whose time has come."""
    async with task_session() as session:
        await EventReminderManager(session).send_due_reminders()

@celery_app.task
def send_personal_event_reminders():
    """Celery task that sends members' personal event reminders that are due."""
    import asyncio
    asyncio.run(_send_personal_event_reminders())
