"""Closes next-read polls whose closing time has passed (FR-CLB-17 deadline)."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.celery_app import celery_app
from src.backend.clubs.club_membership.models.membership import ClubMembership
from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.voting.models.voting import VotingPoll
from src.backend.clubs.voting.schemas.voting import VotingStatus
from src.backend.core.task import task_session
from src.backend.core.time import utcnow_naive
from src.backend.identity.auth.models.auth import User
from src.backend.notifications.managers.notification import NotificationManager
from src.backend.notifications.schemas.notification import NotificationCategory, NotificationObjectType
from src.backend.notifications.messages import NotificationKind


async def close_expired_polls(session: AsyncSession) -> int:
    """Marks every active poll past its closing time as closed and tells the club's members.

    Members get the same "poll has closed" notification as when a moderator closes a poll.
    Running it again finds nothing new, so it is safe to run every minute.

    Args:
        session: Async SQLAlchemy session.

    Returns:
        Number of polls closed.
    """
    polls = (await session.execute(
        select(VotingPoll).where(VotingPoll.status == VotingStatus.active, VotingPoll.closes_at <= utcnow_naive())
    )).scalars().all()
    if not polls:
        return 0

    notification_manager = NotificationManager(session)
    for poll in polls:
        poll.status = VotingStatus.closed
        await session.flush()
        club = await session.get(Club, poll.club_id)
        members = (await session.execute(
            select(User).join(ClubMembership, ClubMembership.user_id == User.id)
            .where(ClubMembership.club_id == poll.club_id)
        )).scalars().all()
        await notification_manager.notify_many(
            list(members),
            category=NotificationCategory.poll_closing,
            kind=NotificationKind.poll_closed,
            params={"club": club.name},
            object_type=NotificationObjectType.poll,
            object_id=poll.id,
            club_id=poll.club_id,
        )
    await session.commit()
    return len(polls)


async def _close_expired_polls() -> None:
    async with task_session() as session:
        await close_expired_polls(session)


@celery_app.task
def check_expired_polls():
    """Celery task that closes polls whose closing time has passed. Triggered every 60 seconds by beat."""
    import asyncio
    asyncio.run(_close_expired_polls())
