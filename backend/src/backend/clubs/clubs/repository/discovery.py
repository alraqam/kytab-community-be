from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import select, and_, func, distinct
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.catalog.books.models.book import Work
from src.backend.clubs.club_membership.models.membership import ClubMembership
from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.clubs.schemas.club import ClubTypes
from src.backend.clubs.reading_session.models.reading_session import ReadingSession, Milestone
from src.backend.clubs.thread.models.thread import Thread, Post
from src.backend.library.shelf.models.shelf import Shelf, ShelfItem

# A club counts as "active this week" with posts in its discussions in this many days.
ACTIVITY_WINDOW_DAYS = 7


@dataclass
class ClubDiscoveryRepository:
    """Data-access layer for the club directory and "which clubs read this book" queries."""

    session: AsyncSession

    async def get_listed_clubs(self) -> list[Club]:
        """Returns all clubs shown in the directory: non-secret and not archived.

        Returns:
            List of Club instances.
        """
        stmt = select(Club).where(
            and_(
                Club.club_type != ClubTypes.secret,
                Club.is_archived == False,
            ))
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_user_clubs(
            self,
            user_id: int
    ) -> list[Club]:
        """Returns the non-archived clubs a user is a member of, secret ones included.

        Args:
            user_id: ID of the user.

        Returns:
            List of Club instances.
        """
        stmt = (
            select(Club)
            .join(ClubMembership, ClubMembership.club_id == Club.id)
            .where(
                and_(
                    ClubMembership.user_id == user_id,
                    Club.is_archived == False,
                ))
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def count_posts_since(
            self,
            since: datetime
    ) -> dict[int, int]:
        """Counts posts written in each club's discussions since a moment.

        Args:
            since: Start of the window.

        Returns:
            Mapping of club ID to number of posts; clubs without posts are absent.
        """
        stmt = (
            select(Thread.club_id, func.count(Post.id))
            .join(Post, Post.thread_id == Thread.id)
            .where(Post.created_at >= since)
            .group_by(Thread.club_id)
        )
        result = await self.session.execute(stmt)
        return {club_id: count for club_id, count in result.all()}

    async def count_club_posts_since(
            self,
            club_id: int,
            since: datetime
    ) -> int:
        """Counts posts written in one club's discussions since a moment.

        Args:
            club_id: ID of the club.
            since: Start of the window.

        Returns:
            Number of posts.
        """
        stmt = (
            select(func.count(Post.id))
            .join(Thread, Thread.id == Post.thread_id)
            .where(and_(Thread.club_id == club_id, Post.created_at >= since))
        )
        return (await self.session.execute(stmt)).scalar_one()

    async def get_active_sessions(
            self,
            club_ids: list[int]
    ) -> list[ReadingSession]:
        """Returns the active reading sessions of the given clubs, oldest first.

        Args:
            club_ids: IDs of the clubs.

        Returns:
            List of ReadingSession instances.
        """
        if not club_ids:
            return []
        stmt = (
            select(ReadingSession)
            .where(
                and_(
                    ReadingSession.club_id.in_(club_ids),
                    ReadingSession.status == "active",
                ))
            .order_by(ReadingSession.created_at)
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_works(
            self,
            work_ids: list[int]
    ) -> dict[int, Work]:
        """Fetches works by ID.

        Args:
            work_ids: IDs of the works.

        Returns:
            Mapping of work ID to Work instance.
        """
        if not work_ids:
            return {}
        result = await self.session.execute(select(Work).where(Work.id.in_(work_ids)))
        return {work.id: work for work in result.scalars().all()}

    async def get_works_read_in_clubs(
            self,
            limit: int
    ) -> list[tuple[int, int]]:
        """Returns the books most listed clubs are reading now.

        Args:
            limit: Maximum number of books.

        Returns:
            List of (work ID, number of clubs) pairs, most clubs first.
        """
        club_count = func.count(distinct(ReadingSession.club_id))
        stmt = (
            select(ReadingSession.work_id, club_count)
            .join(Club, Club.id == ReadingSession.club_id)
            .where(
                and_(
                    ReadingSession.status == "active",
                    Club.club_type != ClubTypes.secret,
                    Club.is_archived == False,
                ))
            .group_by(ReadingSession.work_id)
            .order_by(club_count.desc(), ReadingSession.work_id)
            .limit(limit)
        )
        result = await self.session.execute(stmt)
        return [(work_id, count) for work_id, count in result.all()]

    async def get_clubs_reading_work(
            self,
            work_id: int
    ) -> list[tuple[Club, ReadingSession]]:
        """Returns the listed clubs reading a work now, with their active session.

        Args:
            work_id: ID of the work.

        Returns:
            List of (Club, ReadingSession) pairs.
        """
        stmt = (
            select(Club, ReadingSession)
            .join(ReadingSession, ReadingSession.club_id == Club.id)
            .where(
                and_(
                    ReadingSession.work_id == work_id,
                    ReadingSession.status == "active",
                    Club.club_type != ClubTypes.secret,
                    Club.is_archived == False,
                ))
        )
        result = await self.session.execute(stmt)
        return [(row[0], row[1]) for row in result.all()]

    async def get_session_milestones(
            self,
            session_id: int
    ) -> list[Milestone]:
        """Returns a session's milestones in reading order.

        Args:
            session_id: ID of the reading session.

        Returns:
            List of Milestone instances.
        """
        stmt = select(Milestone).where(Milestone.session_id == session_id).order_by(Milestone.order_index)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def count_work_readers(
            self,
            work_id: int
    ) -> int:
        """Counts the users who have a work on any of their shelves.

        Args:
            work_id: ID of the work.

        Returns:
            Number of distinct users.
        """
        stmt = (
            select(func.count(distinct(Shelf.user_id)))
            .join(ShelfItem, ShelfItem.shelf_id == Shelf.id)
            .where(ShelfItem.work_id == work_id)
        )
        result = await self.session.execute(stmt)
        return result.scalar_one()
