from datetime import datetime, date, timedelta, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.clubs.reading_session.models.reading_session import Milestone, MilestoneProgress
from src.backend.clubs.reading_session.repository.milestone import MilestoneRepository
from src.backend.identity.auth.models.auth import User
from src.backend.identity.feed.repository.club_feed import ClubFeedRepository
from src.backend.identity.feed.schemas.feed import HomeSummary, CurrentReading, MyClubProgress, ClubActivityItem, \
    ClubActivityKind
from src.backend.identity.profile.repository.profile import ProfileRepository
from src.backend.notifications.services.details import has_reached

RECENT_DAYS = 7
EVENT_DAYS_AHEAD = 14
ACTIVITY_LIMIT = 30
BODY_PREVIEW = 300
PARTICIPANTS_SHOWN = 3


def current_milestone(milestones: list[Milestone], today: date) -> Milestone | None:
    """Returns the stage a club is on by date: the first milestone whose target date has not passed.

    Args:
        milestones: Milestones in reading order.
        today: Today's date.

    Returns:
        Milestone, or None when the session has none.
    """
    return next((m for m in milestones if m.target_date >= today), milestones[-1] if milestones else None)


def progress_percent(milestones: list[Milestone], progress: MilestoneProgress | None) -> int:
    """Works out how far through the book a member's marker is.

    Uses pages when the last milestone ends on a page, and the stage position otherwise.

    Args:
        milestones: The session's milestones in reading order.
        progress: The member's marker, or None.

    Returns:
        0-100.
    """
    if progress is None or not milestones:
        return 0
    if progress.is_finished:
        return 100
    reached = next((m for m in milestones if m.id == progress.milestone_id), None)
    if reached is None:
        return 0
    last = milestones[-1]
    if reached.boundary_type == "page" and last.boundary_type == "page" and last.boundary_value:
        return min(100, round(reached.boundary_value * 100 / last.boundary_value))
    return round((milestones.index(reached) + 1) * 100 / len(milestones))


class ClubFeedManager:
    """Builds the home summary and the club activity feed for a member."""

    def __init__(
            self,
            session: AsyncSession
    ):
        """
        Args:
            session: Async SQLAlchemy session.
        """
        self.session = session
        self.feed_repo = ClubFeedRepository(session)
        self.profile_repo = ProfileRepository(session)
        self.milestone_repo = MilestoneRepository(session)

    async def get_summary(
            self,
            user: User
    ) -> HomeSummary:
        """Builds the home hero and sidebar: books being read (club and personal), clubs, and counts.

        Club reads come first, ordered by the nearest stage date; personal reads follow by latest
        progress. A book on the "currently reading" shelf that a club is also reading appears once,
        as the club read, with the personal page count added.

        Args:
            user: Current user.

        Returns:
            HomeSummary payload.
        """
        today = date.today()
        clubs = await self.feed_repo.get_user_clubs(user.id)

        club_reads: list[CurrentReading] = []
        club_rows: list[MyClubProgress] = []
        for membership, club in clubs:
            reading_session = await self.feed_repo.get_active_session(club.id)
            if reading_session is None:
                club_rows.append(MyClubProgress(club_id=club.id, club_name=club.name, role=membership.role))
                continue

            milestones = await self.feed_repo.get_milestones(reading_session.id)
            progress = await self.feed_repo.get_progress(reading_session.id, user.id)
            current = current_milestone(milestones, today)
            percent = progress_percent(milestones, progress)
            club_rows.append(MyClubProgress(
                club_id=club.id,
                club_name=club.name,
                role=membership.role,
                work_id=reading_session.work_id,
                work_title=reading_session.work_title,
                milestone_label=current.label if current else None,
                progress=percent,
            ))
            if progress is not None and progress.is_finished:
                continue

            work = await self.feed_repo.get_work(reading_session.work_id)
            club_reads.append(CurrentReading(
                club_id=club.id,
                club_name=club.name,
                work_id=reading_session.work_id,
                work_title=reading_session.work_title or (work.canonical_title if work else ""),
                cover_url=work.cover_url if work else None,
                author=work.authors[0].name if work and work.authors else None,
                milestone_label=current.label if current else None,
                target_page=current.boundary_value if current and current.boundary_type == "page" else None,
                target_date=current.target_date if current else None,
                progress=percent,
            ))

        personal_reads: list[CurrentReading] = []
        for item in await self.feed_repo.get_currently_reading(user.id):
            log = await self.feed_repo.get_latest_log(item.id)
            total = await self.feed_repo.get_page_count(item.work_id, item.edition_id)
            pages = log.pages_read if log else None
            club_read = next((read for read in club_reads if read.work_id == item.work_id), None)
            if club_read is not None:
                club_read.pages_read, club_read.total_pages = pages, total
                continue
            work = await self.feed_repo.get_work(item.work_id)
            personal_reads.append(CurrentReading(
                work_id=item.work_id,
                work_title=item.work_title or (work.canonical_title if work else ""),
                cover_url=work.cover_url if work else None,
                author=work.authors[0].name if work and work.authors else None,
                pages_read=pages,
                total_pages=total,
                progress=min(100, round(pages * 100 / total)) if pages and total else 0,
                updated_at=log.created_at if log else item.created_at,
            ))

        club_reads.sort(key=lambda read: read.target_date or date.max)
        personal_reads.sort(key=lambda read: read.updated_at or datetime.min.replace(tzinfo=timezone.utc), reverse=True)

        club_ids = [club.id for _, club in clubs]
        polls = await self.feed_repo.get_active_polls(club_ids)
        return HomeSummary(
            reading=club_reads + personal_reads,
            clubs=club_rows,
            new_posts=await self.feed_repo.count_posts_by_others(
                club_ids, user.id, datetime.now() - timedelta(days=RECENT_DAYS)
            ),
            new_polls=len([poll for poll in polls if not await self.feed_repo.has_voted(poll.id, user.id)]),
        )

    async def _actor(
            self,
            user_id: int | None,
            username: str | None
    ) -> dict:
        """Returns the actor fields of an activity item.

        Args:
            user_id: ID of the acting user, or None.
            username: Username of the acting user, or None.

        Returns:
            Dict with actor_id, actor_username, and actor_fullname.
        """
        profile = await self.profile_repo.get_profile_by_user(user_id) if user_id else None
        return {"actor_id": user_id, "actor_username": username, "actor_fullname": profile.fullname if profile else None}

    async def get_club_activity(
            self,
            user: User
    ) -> list[ClubActivityItem]:
        """Builds the club activity feed: new threads, recent posts, newly opened stages,
        upcoming events, and open polls in the user's clubs, newest first.

        Post text is only included when the user has reached the post's stage (and, for
        "Yakuniy" threads, finished the book) and the post is not marked as a spoiler.

        Args:
            user: Current user.

        Returns:
            Up to ACTIVITY_LIMIT ClubActivityItem instances.
        """
        now = datetime.now()
        since = now - timedelta(days=RECENT_DAYS)
        clubs = {club.id: club for _, club in await self.feed_repo.get_user_clubs(user.id)}
        club_ids = list(clubs)
        items: list[ClubActivityItem] = []
        milestones: dict[int, Milestone | None] = {}

        async def milestone_of(milestone_id: int | None) -> Milestone | None:
            if milestone_id is None:
                return None
            if milestone_id not in milestones:
                milestones[milestone_id] = await self.milestone_repo.get_milestone_by_id(milestone_id)
            return milestones[milestone_id]

        new_thread_ids = set()
        for thread in await self.feed_repo.get_recent_threads(club_ids, since):
            new_thread_ids.add(thread.id)
            posts = await self.feed_repo.get_thread_posts(thread.id)
            milestone = await milestone_of(thread.milestone_id)
            names = []
            for post in posts:
                if post.author_username and post.author_username not in names:
                    names.append(post.author_username)
            items.append(ClubActivityItem(
                id=f"t{thread.id}",
                kind=ClubActivityKind.thread,
                created_at=thread.created_at,
                club_id=thread.club_id,
                club_name=clubs[thread.club_id].name,
                **await self._actor(thread.created_by_id, thread.created_by_username),
                thread_id=thread.id,
                thread_title=thread.title,
                milestone_id=thread.milestone_id,
                milestone_label=milestone.label if milestone else None,
                reply_count=max(0, len(posts) - 1),
                participant_names=names[:PARTICIPANTS_SHOWN],
            ))

        seen_threads = set()
        for post, thread in await self.feed_repo.get_recent_posts(club_ids, user.id, since):
            if thread.id in new_thread_ids or thread.id in seen_threads:
                continue
            seen_threads.add(thread.id)
            milestone = await milestone_of(thread.milestone_id)
            locked = bool(milestone) and not await has_reached(self.session, user.id, milestone, final=bool(thread.is_final))
            items.append(ClubActivityItem(
                id=f"p{post.id}",
                kind=ClubActivityKind.post,
                created_at=post.created_at,
                club_id=thread.club_id,
                club_name=clubs[thread.club_id].name,
                **await self._actor(post.author_id, post.author_username),
                thread_id=thread.id,
                thread_title=thread.title,
                milestone_id=thread.milestone_id,
                milestone_label=milestone.label if milestone else None,
                locked=locked,
                unlock_page=milestone.boundary_value if locked and milestone.boundary_type == "page" else None,
                body=None if locked or post.is_spoiler else post.body[:BODY_PREVIEW],
            ))

        sessions = {}
        for club_id in club_ids:
            reading_session = await self.feed_repo.get_active_session(club_id)
            if reading_session:
                sessions[reading_session.id] = reading_session
        for milestone, started in await self.feed_repo.get_milestones_starting(list(sessions), since.date(), now.date()):
            reading_session = sessions[milestone.session_id]
            items.append(ClubActivityItem(
                id=f"m{milestone.id}",
                kind=ClubActivityKind.milestone_opened,
                created_at=datetime.combine(started, datetime.min.time(), tzinfo=timezone.utc),
                club_id=reading_session.club_id,
                club_name=clubs[reading_session.club_id].name,
                milestone_id=milestone.id,
                milestone_label=milestone.label,
                reached=await has_reached(self.session, user.id, milestone),
                thread_count=await self.feed_repo.count_milestone_threads(milestone.id),
            ))

        now_utc = datetime.now(timezone.utc)
        for event in await self.feed_repo.get_upcoming_events(club_ids, now_utc, now_utc + timedelta(days=EVENT_DAYS_AHEAD)):
            rsvps = await self.feed_repo.get_rsvps(event.id)
            mine = next((rsvp.response for rsvp in rsvps if rsvp.user_id == user.id), None)
            items.append(ClubActivityItem(
                id=f"e{event.id}",
                kind=ClubActivityKind.event,
                created_at=event.created_at,
                club_id=event.club_id,
                club_name=clubs[event.club_id].name,
                **await self._actor(event.created_by_id, event.created_by_username),
                event_id=event.id,
                event_title=event.title,
                start_at=event.start_at,
                going_count=len([rsvp for rsvp in rsvps if rsvp.response == "yes"]),
                my_rsvp=mine,
            ))

        for poll in await self.feed_repo.get_active_polls(club_ids):
            items.append(ClubActivityItem(
                id=f"v{poll.id}",
                kind=ClubActivityKind.poll,
                created_at=poll.created_at,
                club_id=poll.club_id,
                club_name=clubs[poll.club_id].name,
                **await self._actor(poll.created_by_id, poll.created_by_username),
                poll_id=poll.id,
                poll_title=poll.title or "",
                candidate_count=await self.feed_repo.count_candidates(poll.id),
                closes_at=poll.closes_at,
                voted=await self.feed_repo.has_voted(poll.id, user.id),
            ))

        items.sort(key=lambda item: item.created_at.replace(tzinfo=None), reverse=True)
        return items[:ACTIVITY_LIMIT]
