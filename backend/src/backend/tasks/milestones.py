from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from src.backend.celery_app import celery_app
from src.backend.clubs.club_membership.managers.membership import ClubMembershipManager
from src.backend.clubs.clubs.managers.club import ClubManager
from src.backend.clubs.reading_session.repository.milestone import MilestoneRepository
from src.backend.clubs.reading_session.repository.progress import MilestoneProgressRepository
from src.backend.clubs.reading_session.repository.session import ReadingSessionRepository
from src.backend.core.storage import StorageService
from src.backend.core.task import task_session
from src.backend.identity.users.managers.user import UserManager
from src.backend.notifications.managers.notification import NotificationManager
from src.backend.notifications.schemas.notification import NotificationCategory, NotificationObjectType
from src.backend.notifications.services.schedule import DEFAULT_TIMEZONE
from src.backend.notifications.messages import NotificationKind


async def _send_milestone_notifications():
    """Notifies club members about reading stages: a new stage starts today (the previous one
    ended yesterday), and a stage ends tomorrow for members who have not reached it yet.

    Stage dates are calendar days of the platform's time zone. Each notice is marked before it is
    sent, so a repeated or redelivered run never sends it twice.
    """
    now = datetime.now(timezone.utc)
    today = now.astimezone(ZoneInfo(DEFAULT_TIMEZONE)).date()

    async with task_session() as session:
        milestone_repo = MilestoneRepository(session)
        progress_repo = MilestoneProgressRepository(session)
        reading_session_repo = ReadingSessionRepository(session)
        club_manager = ClubManager(session, StorageService())
        membership_manager = ClubMembershipManager(session)
        user_manager = UserManager(session)
        notification_manager = NotificationManager(session)

        async def members_of(club):
            return [
                await user_manager.get_user_by_id(member.user_id)
                for member in await membership_manager.get_club_members(club)
            ]

        for ended in await milestone_repo.get_active_milestones_ending_on(today - timedelta(days=1)):
            milestones = sorted(await milestone_repo.get_session_milestones(ended.session_id), key=lambda m: m.order_index)
            opened = next((m for m in milestones if m.order_index > ended.order_index), None)
            if opened is None or opened.opened_notice_sent_at is not None:
                continue
            await milestone_repo.mark_opened_notice_sent(opened, now)
            reading_session = await reading_session_repo.get_session_by_id(ended.session_id)
            club = await club_manager.get_club_by_id(reading_session.club_id)
            await notification_manager.notify_many(
                await members_of(club),
                category=NotificationCategory.milestone_opened,
                kind=NotificationKind.milestone_opened,
                params={"stage": opened.label, "club": club.name},
                object_type=NotificationObjectType.milestone,
                object_id=opened.id,
                club_id=club.id,
            )

        for ending in await milestone_repo.get_active_milestones_ending_on(today + timedelta(days=1)):
            if ending.ending_notice_sent_at is not None:
                continue
            await milestone_repo.mark_ending_notice_sent(ending, now)
            milestones = {m.id: m for m in await milestone_repo.get_session_milestones(ending.session_id)}
            progress = {p.user_id: p for p in await progress_repo.get_session_milestone_progress(ending.session_id)}
            reading_session = await reading_session_repo.get_session_by_id(ending.session_id)
            club = await club_manager.get_club_by_id(reading_session.club_id)
            behind = []
            for member in await members_of(club):
                marker = progress.get(member.id)
                reached = milestones.get(marker.milestone_id) if marker else None
                if marker and (marker.is_finished or (reached and reached.order_index >= ending.order_index)):
                    continue
                behind.append(member)
            await notification_manager.notify_many(
                behind,
                category=NotificationCategory.milestone_date_reached,
                kind=NotificationKind.milestone_ending,
                params={"stage": ending.label, "club": club.name},
                object_type=NotificationObjectType.milestone,
                object_id=ending.id,
                club_id=club.id,
            )
        await session.commit()

@celery_app.task
def send_milestone_notifications():
    """Celery task that sends "stage started" and "stage ends tomorrow" notifications."""
    import asyncio
    asyncio.run(_send_milestone_notifications())
