from collections import defaultdict
from datetime import datetime, timedelta, timezone

from src.backend.core.task import task_session
from src.backend.core.time import as_naive_utc, as_utc
from src.backend.identity.users.managers.user import UserManager
from src.backend.notifications.services.email import send_digest_email
from src.backend.notifications.repository.notification import NotificationRepository
from src.backend.notifications.repository.preference import NotificationPreferenceRepository
from src.backend.notifications.repository.schedule import NotificationScheduleRepository
from src.backend.notifications.services.schedule import is_digest_due, to_get_schedule
from src.backend.notifications.schemas.notification import DigestFrequency
from src.backend.celery_app import celery_app

_DIGEST_WINDOWS = {
    DigestFrequency.daily: timedelta(days=1),
    DigestFrequency.weekly: timedelta(days=7),
}

async def _send_digests(frequency: DigestFrequency) -> None:
    """Sends one digest email to every user opted into the given digest frequency whose digest time
    (and, for weekly digests, day) falls in the current hour of their time zone. The task runs every hour.

    A user's digest gathers every preference set to this frequency (each category and club) into a
    single email (FR-NTF-05). Deleted and suspended accounts get none; their window still moves on,
    so nothing old piles up for later.

    Args:
        frequency: Digest frequency to process ("daily" or "weekly").
    """
    now = datetime.now(timezone.utc)

    async with task_session() as session:
        preference_repo = NotificationPreferenceRepository(session)
        notification_repo = NotificationRepository(session)
        user_manager = UserManager(session)
        schedule_repo = NotificationScheduleRepository(session)

        by_user: dict[int, list] = defaultdict(list)
        for preference in await preference_repo.get_by_digest_frequency(frequency):
            by_user[preference.user_id].append(preference)

        for user_id, preferences in by_user.items():
            schedule = to_get_schedule(await schedule_repo.get_by_user(user_id))
            if not is_digest_due(schedule, frequency, now):
                continue
            notifications = []
            for preference in preferences:
                since = as_utc(preference.last_digest_sent_at) if preference.last_digest_sent_at else now - _DIGEST_WINDOWS[frequency]
                notifications += await notification_repo.get_notifications_since(
                    user_id, preference.category, preference.club_id, since
                )
                await preference_repo.update_last_digest_sent_at(preference, as_naive_utc(now))
            user = await user_manager.get_user_by_id(user_id)
            if notifications and user.is_active and not user.is_deleted:
                notifications.sort(key=lambda n: n.created_at)
                send_digest_email.delay(user.email, [notification.title for notification in notifications])
        await session.commit()

@celery_app.task
def send_daily_digests():
    """Celery task that sends digest emails for all preferences set to a daily digest."""
    import asyncio
    asyncio.run(_send_digests(DigestFrequency.daily))

@celery_app.task
def send_weekly_digests():
    """Celery task that sends digest emails for all preferences set to a weekly digest."""
    import asyncio
    asyncio.run(_send_digests(DigestFrequency.weekly))
