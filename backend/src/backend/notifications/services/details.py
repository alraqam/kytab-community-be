from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.clubs.events.repository.event import ClubEventRepository
from src.backend.clubs.reading_session.models.reading_session import Milestone
from src.backend.clubs.reading_session.repository.milestone import MilestoneRepository
from src.backend.clubs.reading_session.repository.progress import MilestoneProgressRepository
from src.backend.clubs.thread.repository.posts import PostRepository
from src.backend.clubs.thread.repository.thread import ThreadRepository
from src.backend.identity.auth.models.auth import User
from src.backend.notifications.models.notification import Notification
from src.backend.notifications.schemas.notification import GetNotification, NotificationObjectType

QUOTE_LENGTH = 200


async def has_reached(
        session: AsyncSession,
        user_id: int,
        milestone: Milestone,
        final: bool = False,
) -> bool:
    """Checks whether a user has reached a milestone of a club read (or finished the book, for final threads).

    Args:
        session: Async SQLAlchemy session.
        user_id: ID of the reader.
        milestone: Milestone to check.
        final: True for a "Yakuniy" thread, which needs the whole book finished.

    Returns:
        True if the user may read content gated at this milestone.
    """
    progress = await MilestoneProgressRepository(session).get_user_milestone_progress(milestone.session_id, user_id)
    if progress is None:
        return False
    if progress.is_finished:
        return True
    if final:
        return False
    reached = await MilestoneRepository(session).get_milestone_by_id(progress.milestone_id)
    return reached is not None and reached.order_index >= milestone.order_index


async def to_notification_views(
        session: AsyncSession,
        user: User,
        notifications: list[Notification],
) -> list[GetNotification]:
    """Adds what the notification list shows: stage label, a spoiler-safe quote, and event start.

    Post text is only quoted when the viewer has reached the post's stage and the post is
    not marked as a spoiler, so notifications never leak gated content.

    Args:
        session: Async SQLAlchemy session.
        user: Viewer the notifications belong to.
        notifications: Notification instances to describe.

    Returns:
        List of GetNotification in the same order.
    """
    post_repo = PostRepository(session)
    thread_repo = ThreadRepository(session)
    milestone_repo = MilestoneRepository(session)
    event_repo = ClubEventRepository(session)
    views = []
    for notification in notifications:
        view = GetNotification.model_validate(notification, from_attributes=True)
        if notification.object_type == NotificationObjectType.post and notification.object_id:
            post = await post_repo.get_post_by_id(notification.object_id)
            thread = await thread_repo.get_thread_by_id(post.thread_id) if post else None
            if post and thread:
                milestone = await milestone_repo.get_milestone_by_id(thread.milestone_id) if thread.milestone_id else None
                if milestone:
                    view.milestone_label = milestone.label
                    view.locked = not await has_reached(session, user.id, milestone, final=bool(thread.is_final))
                if not view.locked and not post.is_spoiler and not post.deleted_at:
                    view.quote = post.body[:QUOTE_LENGTH]
        elif notification.object_type == NotificationObjectType.milestone and notification.object_id:
            milestone = await milestone_repo.get_milestone_by_id(notification.object_id)
            view.milestone_label = milestone.label if milestone else None
        elif notification.object_type == NotificationObjectType.event and notification.object_id:
            event = await event_repo.get_event_by_id(notification.object_id)
            view.starts_at = event.start_at if event else None
        views.append(view)
    return views
