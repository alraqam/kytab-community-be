from dataclasses import dataclass
from datetime import datetime, date

from sqlalchemy import select, and_, func, desc
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.catalog.books.models.book import Work, Edition
from src.backend.clubs.club_membership.models.membership import ClubMembership
from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.events.models.event import ClubEvent, EventRSVP
from src.backend.clubs.reading_session.models.reading_session import ReadingSession, Milestone, MilestoneProgress
from src.backend.clubs.thread.models.thread import Thread, Post
from src.backend.clubs.voting.models.voting import VotingPoll, PollCandidate, PollVote
from src.backend.library.progress.models.progress import ReadingPeriod, ProgressLog
from src.backend.library.shelf.models.shelf import Shelf, ShelfItem


@dataclass
class ClubFeedRepository:
    """Data-access layer for the home summary and the club activity feed."""

    session: AsyncSession

    async def get_user_clubs(
            self,
            user_id: int
    ) -> list[tuple[ClubMembership, Club]]:
        """Returns the user's memberships in non-archived clubs.

        Args:
            user_id: ID of the user.

        Returns:
            List of (ClubMembership, Club) pairs.
        """
        stmt = (
            select(ClubMembership, Club)
            .join(Club, Club.id == ClubMembership.club_id)
            .where(and_(ClubMembership.user_id == user_id, Club.is_archived == False))
        )
        result = await self.session.execute(stmt)
        return [(row[0], row[1]) for row in result.all()]

    async def get_active_session(
            self,
            club_id: int
    ) -> ReadingSession | None:
        """Returns the club's oldest active reading session.

        Args:
            club_id: ID of the club.

        Returns:
            ReadingSession instance, or None.
        """
        stmt = (
            select(ReadingSession)
            .where(and_(ReadingSession.club_id == club_id, ReadingSession.status == "active"))
            .order_by(ReadingSession.created_at)
            .limit(1)
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_milestones(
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

    async def get_progress(
            self,
            session_id: int,
            user_id: int
    ) -> MilestoneProgress | None:
        """Returns the user's marker in a reading session.

        Args:
            session_id: ID of the reading session.
            user_id: ID of the user.

        Returns:
            MilestoneProgress instance, or None before the user set one.
        """
        stmt = select(MilestoneProgress).where(
            and_(MilestoneProgress.session_id == session_id, MilestoneProgress.user_id == user_id)
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_work(
            self,
            work_id: int
    ) -> Work | None:
        """Fetches a work by ID.

        Args:
            work_id: ID of the work.

        Returns:
            Work instance, or None.
        """
        result = await self.session.execute(select(Work).where(Work.id == work_id))
        return result.scalar_one_or_none()

    async def get_page_count(
            self,
            work_id: int,
            edition_id: int | None
    ) -> int | None:
        """Returns the page count of the chosen edition, or of the work's primary edition.

        Args:
            work_id: ID of the work.
            edition_id: ID of the user's chosen edition, or None.

        Returns:
            Number of pages, or None when unknown.
        """
        if edition_id:
            stmt = select(Edition.pages_count).where(Edition.id == edition_id)
            pages = (await self.session.execute(stmt)).scalar_one_or_none()
            if pages:
                return pages
        stmt = select(Edition.pages_count).where(and_(Edition.work_id == work_id, Edition.is_primary == True)).limit(1)
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def get_currently_reading(
            self,
            user_id: int
    ) -> list[ShelfItem]:
        """Returns the items on the user's "currently reading" shelf.

        Args:
            user_id: ID of the user.

        Returns:
            List of ShelfItem instances.
        """
        stmt = (
            select(ShelfItem)
            .join(Shelf, Shelf.id == ShelfItem.shelf_id)
            .where(and_(Shelf.user_id == user_id, Shelf.is_default == True, Shelf.name == "currently_reading"))
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_latest_log(
            self,
            shelf_item_id: int
    ) -> ProgressLog | None:
        """Returns the newest progress log of the item's open reading period.

        Args:
            shelf_item_id: ID of the shelf item.

        Returns:
            ProgressLog instance, or None.
        """
        stmt = (
            select(ProgressLog)
            .join(ReadingPeriod, ReadingPeriod.id == ProgressLog.period_id)
            .where(and_(ReadingPeriod.shelf_item_id == shelf_item_id, ReadingPeriod.finished_at.is_(None)))
            .order_by(desc(ProgressLog.log_date), desc(ProgressLog.created_at))
            .limit(1)
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def count_posts_by_others(
            self,
            club_ids: list[int],
            user_id: int,
            since: datetime
    ) -> int:
        """Counts posts written by other people in the given clubs since a moment.

        Args:
            club_ids: IDs of the clubs.
            user_id: ID of the user whose own posts are not counted.
            since: Start of the window.

        Returns:
            Number of posts.
        """
        if not club_ids:
            return 0
        stmt = (
            select(func.count(Post.id))
            .join(Thread, Thread.id == Post.thread_id)
            .where(and_(
                Thread.club_id.in_(club_ids),
                Post.created_at >= since,
                Post.author_id != user_id,
                Post.deleted_at.is_(None),
            ))
        )
        return (await self.session.execute(stmt)).scalar_one()

    async def get_active_polls(
            self,
            club_ids: list[int]
    ) -> list[VotingPoll]:
        """Returns the open polls of the given clubs.

        Args:
            club_ids: IDs of the clubs.

        Returns:
            List of VotingPoll instances.
        """
        if not club_ids:
            return []
        stmt = select(VotingPoll).where(and_(VotingPoll.club_id.in_(club_ids), VotingPoll.status == "active"))
        return list((await self.session.execute(stmt)).scalars().all())

    async def has_voted(
            self,
            poll_id: int,
            user_id: int
    ) -> bool:
        """Checks whether the user voted in a poll.

        Args:
            poll_id: ID of the poll.
            user_id: ID of the user.

        Returns:
            True if the user voted.
        """
        stmt = select(PollVote.id).where(and_(PollVote.poll_id == poll_id, PollVote.user_id == user_id)).limit(1)
        return (await self.session.execute(stmt)).scalar_one_or_none() is not None

    async def count_candidates(
            self,
            poll_id: int
    ) -> int:
        """Counts the candidates of a poll.

        Args:
            poll_id: ID of the poll.

        Returns:
            Number of candidates.
        """
        stmt = select(func.count(PollCandidate.id)).where(PollCandidate.poll_id == poll_id)
        return (await self.session.execute(stmt)).scalar_one()

    async def get_recent_threads(
            self,
            club_ids: list[int],
            since: datetime
    ) -> list[Thread]:
        """Returns threads created in the given clubs since a moment.

        Args:
            club_ids: IDs of the clubs.
            since: Start of the window.

        Returns:
            List of Thread instances.
        """
        if not club_ids:
            return []
        stmt = select(Thread).where(and_(Thread.club_id.in_(club_ids), Thread.created_at >= since))
        return list((await self.session.execute(stmt)).scalars().all())

    async def get_recent_posts(
            self,
            club_ids: list[int],
            user_id: int,
            since: datetime
    ) -> list[tuple[Post, Thread]]:
        """Returns posts by other people in the given clubs since a moment, newest first.

        Args:
            club_ids: IDs of the clubs.
            user_id: ID of the user whose own posts are left out.
            since: Start of the window.

        Returns:
            List of (Post, Thread) pairs.
        """
        if not club_ids:
            return []
        stmt = (
            select(Post, Thread)
            .join(Thread, Thread.id == Post.thread_id)
            .where(and_(
                Thread.club_id.in_(club_ids),
                Post.created_at >= since,
                Post.author_id != user_id,
                Post.deleted_at.is_(None),
            ))
            .order_by(desc(Post.created_at))
        )
        return [(row[0], row[1]) for row in (await self.session.execute(stmt)).all()]

    async def get_thread_posts(
            self,
            thread_id: int
    ) -> list[Post]:
        """Returns a thread's posts, oldest first.

        Args:
            thread_id: ID of the thread.

        Returns:
            List of Post instances.
        """
        stmt = select(Post).where(and_(Post.thread_id == thread_id, Post.deleted_at.is_(None))).order_by(Post.created_at)
        return list((await self.session.execute(stmt)).scalars().all())

    async def count_milestone_threads(
            self,
            milestone_id: int
    ) -> int:
        """Counts the threads of a milestone.

        Args:
            milestone_id: ID of the milestone.

        Returns:
            Number of threads.
        """
        stmt = select(func.count(Thread.id)).where(Thread.milestone_id == milestone_id)
        return (await self.session.execute(stmt)).scalar_one()

    async def get_upcoming_events(
            self,
            club_ids: list[int],
            start: datetime,
            end: datetime
    ) -> list[ClubEvent]:
        """Returns events of the given clubs starting between two moments.

        Args:
            club_ids: IDs of the clubs.
            start: Earliest start.
            end: Latest start.

        Returns:
            List of ClubEvent instances.
        """
        if not club_ids:
            return []
        stmt = select(ClubEvent).where(and_(
            ClubEvent.club_id.in_(club_ids),
            ClubEvent.start_at >= start,
            ClubEvent.start_at <= end,
        ))
        return list((await self.session.execute(stmt)).scalars().all())

    async def get_rsvps(
            self,
            event_id: int
    ) -> list[EventRSVP]:
        """Returns an event's RSVPs.

        Args:
            event_id: ID of the event.

        Returns:
            List of EventRSVP instances.
        """
        stmt = select(EventRSVP).where(EventRSVP.event_id == event_id)
        return list((await self.session.execute(stmt)).scalars().all())

    async def get_milestones_starting(
            self,
            session_ids: list[int],
            since: date,
            until: date
    ) -> list[tuple[Milestone, date]]:
        """Returns milestones that started between two dates (the previous milestone's target date passed).

        Args:
            session_ids: IDs of the reading sessions.
            since: Earliest start date.
            until: Latest start date.

        Returns:
            List of (Milestone, start date) pairs.
        """
        result = []
        for session_id in session_ids:
            milestones = await self.get_milestones(session_id)
            for previous, milestone in zip(milestones, milestones[1:]):
                if since <= previous.target_date <= until:
                    result.append((milestone, previous.target_date))
        return result
