from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.core.dependencies import get_db
from src.backend.identity.feed.managers.feed import FeedManager
from src.backend.identity.feed.managers.club_feed import ClubFeedManager


async def get_feed_manager(
        session: AsyncSession = Depends(get_db)
) -> FeedManager:
    """Builds a FeedManager bound to the request-scoped database session.

    Args:
        session: Database session injected by get_db.

    Returns:
        FeedManager instance.
    """
    return FeedManager(session)


async def get_club_feed_manager(
        session: AsyncSession = Depends(get_db)
) -> ClubFeedManager:
    """Builds a ClubFeedManager bound to the request-scoped database session.

    Args:
        session: Async SQLAlchemy session injected by get_db.

    Returns:
        ClubFeedManager instance.
    """
    return ClubFeedManager(session)
