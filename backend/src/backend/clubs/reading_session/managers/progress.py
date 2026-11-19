from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.clubs.club_membership.permissions.membership import is_club_member, can_view_club
from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.reading_session.dependencies.reading_session import is_milestone_progress_owner
from src.backend.clubs.reading_session.exceptions.reading_session import ActiveSessionError, MilestoneProgressNotFound, \
    MilestoneProgressAlreadyExists
from src.backend.clubs.reading_session.managers.session import ReadingSessionManager
from src.backend.clubs.reading_session.models.reading_session import ReadingSession, Milestone, MilestoneProgress
from src.backend.notifications.repository.notification import NotificationRepository
from src.backend.clubs.reading_session.repository.progress import MilestoneProgressRepository
from src.backend.clubs.reading_session.repository.prompt import DiscussionPromptRepository
from src.backend.identity.auth.models.auth import User
from src.backend.notifications.managers.notification import NotificationManager
from src.backend.notifications.schemas.notification import NotificationCategory, NotificationObjectType
from src.backend.notifications.messages import NotificationKind


class MilestoneProgressManager:
    """Handles business logic for tracking a user's progress through reading session milestones."""

    def __init__(
            self,
            session: AsyncSession
    ):
        self.session = session
        self.progress_repo = MilestoneProgressRepository(session)
        self.session_manager = ReadingSessionManager(session)
        self.prompt_repo = DiscussionPromptRepository(session)
        self.notification_manager = NotificationManager(session)
        self.notification_repo = NotificationRepository(session)

    async def _announce_prompts(
            self,
            user: User,
            reading_session: ReadingSession,
            up_to_order_index: int | None,
    ) -> None:
        """FR-CLB-16: surfaces discussion prompts of the stages the reader has now reached.

        Covers every stage up to `up_to_order_index` (so skipped stages are not missed), or the
        whole book when it is None (finished). Prompts already announced to this reader are skipped,
        so moving the marker back and forth never repeats them.

        Args:
            user: Reader whose marker moved.
            reading_session: Reading session of the marker.
            up_to_order_index: Highest reached stage, or None when the book is finished.
        """
        rows = await self.prompt_repo.get_session_prompts_up_to(reading_session.id, up_to_order_index)
        if not rows:
            return
        already = await self.notification_repo.get_notified_object_ids(
            user.id, NotificationObjectType.discussion_prompt, [prompt.id for prompt, _ in rows]
        )
        for prompt, label in rows:
            if prompt.id in already:
                continue
            await self.notification_manager.notify(
                user,
                category=NotificationCategory.discussion_prompt,
                kind=NotificationKind.prompt_unlocked,
                params={"stage": label, "prompt": prompt.text},
                object_type=NotificationObjectType.discussion_prompt,
                object_id=prompt.id,
                club_id=reading_session.club_id,
            )

    async def create_milestone_progress(
            self,
            user: User,
            club: Club,
            reading_session: ReadingSession,
            milestone: Milestone,
    ) -> MilestoneProgress:
        """Creates a milestone progress record for a club member in an active session.

        Args:
            user: User creating their progress record.
            club: Club the reading session belongs to.
            reading_session: ReadingSession the milestone belongs to.
            milestone: Milestone the user is tracking progress against.

        Returns:
            Newly created MilestoneProgress instance.

        Raises:
            NotClubMemberError: When the user is not a member of a public club.
            ClubAccessDeniedError: When the user is not a member of a private or
                secret club (indistinguishable from the club not existing).
            ActiveSessionError: When the reading session is already completed.
            MilestoneProgressAlreadyExists: When progress for this session already exists.
        """
        await is_club_member(club, user, self.session)

        if reading_session.completed_at:
            raise ActiveSessionError("Session must be active")

        try:
            response = await self.progress_repo.create_milestone_progress(
                session_id=reading_session.id,
                milestone_id=milestone.id,
                user_id=user.id,
            )
        except IntegrityError:
            raise MilestoneProgressAlreadyExists("Milestone progress for this session already exists")

        await self.session.commit()
        await self._announce_prompts(user, reading_session, milestone.order_index)
        return await self.progress_repo.get_milestone_progress_by_id(response.id)

    async def update_milestone_progress(
            self,
            progress: MilestoneProgress,
            user: User,
            reading_session: ReadingSession,
            milestone: Milestone,
    ) -> None:
        """Updates which milestone a progress record points to, for the owning user, in an active session.

        Args:
            progress: MilestoneProgress instance to update.
            user: User expected to own the progress record.
            reading_session: ReadingSession the milestone belongs to.
            milestone: New Milestone to associate with the progress record.

        Raises:
            IsNotProgressOwner: When the user does not own the progress record.
            ActiveSessionError: When the reading session is already completed.
        """
        await is_milestone_progress_owner(progress, user)

        if reading_session.completed_at:
            raise ActiveSessionError("Session must be active")

        await self.progress_repo.update_milestone_progress(
            progress=progress,
            milestone_id=milestone.id,
        )
        if progress.is_finished:
            # Moving the marker to a stage means the reader is back at that stage, not finished.
            await self.progress_repo.update_milestone_progress_finished(progress=progress, status=False)
        await self.session.commit()
        await self._announce_prompts(user, reading_session, milestone.order_index)

    async def finish_milestone_progress(
            self,
            progress: MilestoneProgress,
            user: User,
            reading_session: ReadingSession,
    ) -> None:
        """Marks a milestone progress record as finished, for the owning user.

        Surfaces each discussion prompt attached to the milestone to the user as a
        notification, now that they've reached it.

        Args:
            progress: MilestoneProgress instance to mark finished.
            user: User expected to own the progress record.
            reading_session: ReadingSession the milestone belongs to.

        Raises:
            IsNotProgressOwner: When the user does not own the progress record.
        """
        await is_milestone_progress_owner(progress, user)

        await self.progress_repo.update_milestone_progress_finished(
            progress=progress,
            status=True
        )
        await self.session.commit()
        await self._announce_prompts(user, reading_session, None)

    async def delete_milestone_progress(
            self,
            progress: MilestoneProgress,
            user: User,
    ) -> None:
        """Deletes a milestone progress record, for the owning user.

        Args:
            progress: MilestoneProgress instance to delete.
            user: User expected to own the progress record.

        Raises:
            IsNotProgressOwner: When the user does not own the progress record.
        """
        await is_milestone_progress_owner(progress, user)

        await self.progress_repo.delete_milestone_progress(
            progress=progress,
        )
        await self.session.commit()

    async def get_user_milestone_progress(
            self,
            reading_session: ReadingSession,
            user: User,
    ) -> MilestoneProgress:
        """Fetches a user's milestone progress record for a reading session.

        Args:
            reading_session: ReadingSession to look up progress for.
            user: User whose progress record is fetched.

        Returns:
            Matching MilestoneProgress instance.

        Raises:
            MilestoneProgressNotFound: When no progress record exists for the user and session.
        """
        progress = await self.progress_repo.get_user_milestone_progress(
            session_id=reading_session.id,
            user_id=user.id,
        )
        if not progress:
            raise MilestoneProgressNotFound("Milestone progress not found")
        return progress

    async def get_session_milestone_progress(
            self,
            reading_session: ReadingSession,
            user: User,
            club: Club,
    ) -> list[MilestoneProgress]:
        """Lists all milestone progress records for a reading session.

        Args:
            reading_session: ReadingSession to list progress for.
            user: User requesting the list; must be a club member or platform staff.
            club: Club the reading session belongs to.

        Returns:
            List of matching MilestoneProgress instances.

        Raises:
            NotClubMemberError: When a non-staff user is not a member of a public club.
            ClubAccessDeniedError: When a non-staff user is not a member of a private or
                secret club (indistinguishable from the club not existing).
        """
        await can_view_club(club, user, self.session, viewed=f"member progress in reading session {reading_session.id}")

        progress = await self.progress_repo.get_session_milestone_progress(
            session_id=reading_session.id,
        )
        return progress

    async def get_milestone_by_id(
            self,
            progress_id: int,
    ) -> MilestoneProgress:
        """Fetches a milestone progress record by ID.

        Args:
            progress_id: ID of the progress record to fetch.

        Returns:
            Matching MilestoneProgress instance.

        Raises:
            MilestoneProgressNotFound: When no progress record matches the ID.
        """
        progress = await self.progress_repo.get_milestone_progress_by_id(
            progress_id=progress_id
        )
        if not progress:
            raise MilestoneProgressNotFound("Milestone progress not found")
        return progress