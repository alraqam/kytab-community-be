from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.reading_session.exceptions.reading_session import MilestoneValueError, MilestoneHasProgressError
from src.backend.clubs.reading_session.repository.progress import MilestoneProgressRepository
from src.backend.clubs.reading_session.schemas.reading_session import MilestoneBoundaryType
from src.backend.clubs.reading_session.filters.reading_session import MilestoneFilter
from src.backend.clubs.club_membership.permissions.membership import is_owner_or_moderator, can_view_club
from src.backend.clubs.clubs.managers.club import ClubManager
from src.backend.core.storage import StorageService
from src.backend.clubs.reading_session.exceptions.reading_session import DateInPastError, MilestoneAlreadyExistsError, \
    MilestoneNotFoundError
from src.backend.clubs.reading_session.models.reading_session import ReadingSession, Milestone
from src.backend.clubs.reading_session.repository.milestone import MilestoneRepository
from src.backend.clubs.reading_session.schemas.reading_session import CreateMilestone, UpdateMilestone
from src.backend.clubs.club_membership.managers.membership import ClubMembershipManager
from src.backend.identity.auth.models.auth import User
from src.backend.identity.users.managers.user import UserManager
from src.backend.notifications.managers.notification import NotificationManager
from src.backend.notifications.schemas.notification import NotificationCategory, NotificationObjectType
from src.backend.notifications.messages import NotificationKind


class MilestoneManager:
    """Handles business logic for reading session milestones: creation, updates, deletion, and retrieval."""

    def __init__(
            self,
            session: AsyncSession
    ):
        self.session = session
        self.milestone_repo = MilestoneRepository(session)
        self.progress_repo = MilestoneProgressRepository(session)
        self.club_manager = ClubManager(session, StorageService())
        self.membership_manager = ClubMembershipManager(session)
        self.user_manager = UserManager(session)
        self.notification_manager = NotificationManager(session)

    async def _notify_schedule_change(
            self,
            user: User,
            club,
            kind: NotificationKind,
            params: dict,
            object_id: int,
    ) -> None:
        """Notifies all club members except the acting user about a reading schedule change.

        Args:
            user: User who triggered the schedule change.
            club: Club whose members will be notified.
            title: Notification title text.
            object_id: ID of the milestone the notification refers to.
        """
        memberships = await self.membership_manager.get_memberships(club, user)
        recipients = [
            await self.user_manager.get_user_by_id(membership.user_id)
            for membership in memberships
            if membership.user_id != user.id
        ]
        await self.notification_manager.notify_many(
            recipients,
            category=NotificationCategory.general,
            kind=kind,
            params=params,
            object_type=NotificationObjectType.milestone,
            object_id=object_id,
            club_id=club.id,
            actor_id=user.id,
        )

    async def create_milestone(
            self,
            user: User,
            reading_session: ReadingSession,
            request: CreateMilestone
    ) -> Milestone:
        """Creates a new milestone for a reading session and notifies club members.

        Args:
            user: Owner or moderator creating the milestone.
            reading_session: ReadingSession the milestone belongs to.
            request: CreateMilestone payload with label, boundary, and target date.

        Returns:
            Newly created Milestone instance.

        Raises:
            IsNotClubOwnerError: When the user is not the club owner or a moderator.
            DateInPastError: When the target date is outside the session's date range.
            MilestoneAlreadyExistsError: When a milestone with the same boundary already exists.
            MilestoneValueError: When a percent boundary value exceeds 100.
        """
        club = await self.club_manager.get_club_by_id(reading_session.club_id)
        is_owner_or_moderator(club, user.id)

        if request.target_date <= reading_session.created_at.date() or request.target_date > reading_session.deadline.date():
            raise DateInPastError("Milestone target date can not be before reading session")

        exists = await self.milestone_repo.exists_milestone(reading_session.id, request.boundary_type, request.boundary_value)
        if exists:
            raise MilestoneAlreadyExistsError("Milestone already exists")

        if request.boundary_type == MilestoneBoundaryType.percent and request.boundary_value > 100:
            raise MilestoneValueError("Milestone percent value can not be greater than 100")

        response = await self.milestone_repo.create_milestone(
            session_id=reading_session.id,
            label=request.label,
            boundary_type=request.boundary_type,
            boundary_value=request.boundary_value,
            target_date=request.target_date,
            order_index=request.order_index,
        )

        await self.session.commit()

        await self._notify_schedule_change(
            user, club,
            kind=NotificationKind.milestone_added,
            params={"club": club.name, "stage": response.label},
            object_id=response.id,
        )
        return response

    async def update_milestone(
            self,
            user: User,
            reading_session: ReadingSession,
            milestone: Milestone,
            request: UpdateMilestone
    ) -> None:
        """Updates a milestone's fields and notifies club members of the schedule change.

        Args:
            user: Owner or moderator updating the milestone.
            reading_session: ReadingSession the milestone belongs to.
            milestone: Milestone instance to update.
            request: UpdateMilestone payload with the fields to change.

        Raises:
            IsNotClubOwnerError: When the user is not the club owner or a moderator.
            DateInPastError: When the target date is outside the session's date range.
            MilestoneAlreadyExistsError: When a milestone with the same boundary already exists.
            MilestoneValueError: When a percent boundary value exceeds 100.
        """
        club = await self.club_manager.get_club_by_id(reading_session.club_id)
        is_owner_or_moderator(club, user.id)

        # Every field is optional: validate only what is being changed, against the merged result.
        if request.target_date is not None and (
                request.target_date <= reading_session.created_at.date()
                or request.target_date > reading_session.deadline.date()
        ):
            raise DateInPastError("Milestone target date can not be before reading session")

        boundary_type = request.boundary_type or milestone.boundary_type
        boundary_value = request.boundary_value if request.boundary_value is not None else milestone.boundary_value
        if request.boundary_type is not None or request.boundary_value is not None:
            exists = await self.milestone_repo.exists_milestone(
                reading_session.id, boundary_type, boundary_value, exclude_milestone_id=milestone.id
            )
            if exists:
                raise MilestoneAlreadyExistsError("Milestone already exists")

        if boundary_type == MilestoneBoundaryType.percent and boundary_value > 100:
            raise MilestoneValueError("Milestone percent value can not be greater than 100")

        await self.milestone_repo.update_milestone(
            milestone=milestone,
            label=request.label,
            boundary_type=request.boundary_type,
            boundary_value=request.boundary_value,
            target_date=request.target_date,
            order_index=request.order_index,
        )
        await self.session.commit()

        await self._notify_schedule_change(
            user, club,
            kind=NotificationKind.milestone_changed,
            params={"club": club.name, "stage": milestone.label},
            object_id=milestone.id,
        )

    async def delete_milestone(
            self,
            user: User,
            reading_session: ReadingSession,
            milestone: Milestone,
    ) -> None:
        """Deletes a milestone and notifies club members of the schedule change.

        Args:
            user: Owner or moderator deleting the milestone.
            reading_session: ReadingSession the milestone belongs to.
            milestone: Milestone instance to delete.

        Raises:
            IsNotClubOwnerError: When the user is not the club owner or a moderator.
        """
        club = await self.club_manager.get_club_by_id(reading_session.club_id)
        is_owner_or_moderator(club, user.id)

        # Members' progress markers point at this milestone; deleting it would silently wipe them.
        if await self.progress_repo.exists_for_milestone(milestone.id):
            raise MilestoneHasProgressError("Milestone has member progress")

        milestone_id = milestone.id
        milestone_label = milestone.label
        await self.milestone_repo.delete_milestone(
            milestone=milestone,
        )
        await self.session.commit()

        await self._notify_schedule_change(
            user, club,
            kind=NotificationKind.milestone_removed,
            params={"club": club.name, "stage": milestone_label},
            object_id=milestone_id,
        )

    async def get_session_milestones(
            self,
            reading_session: ReadingSession,
            club: Club,
            user: User,
            filters: MilestoneFilter
    ) -> list[Milestone]:
        """Lists a reading session's milestones matching the given filters.

        Args:
            reading_session: ReadingSession whose milestones are listed.
            club: Club the session belongs to.
            user: User requesting the milestones; must be a club member or platform staff.
            filters: MilestoneFilter with search and ordering criteria.

        Returns:
            List of matching Milestone instances.

        Raises:
            NotClubMemberError: When a non-staff user is not a member of a public club.
            ClubAccessDeniedError: When a non-staff user is not a member of a private or
                secret club (indistinguishable from the club not existing).
        """
        await can_view_club(club, user, self.session, viewed=f"milestones of reading session {reading_session.id}")
        milestones = await self.milestone_repo.get_session_milestones(
            session_id=reading_session.id,
            filters=filters
        )
        return milestones

    async def get_milestone_by_id(
            self,
            milestone_id: int,
    ) -> Milestone:
        """Fetches a milestone by ID.

        Args:
            milestone_id: ID of the milestone to fetch.

        Returns:
            Matching Milestone instance.

        Raises:
            MilestoneNotFoundError: When no milestone matches the ID.
        """
        milestone = await self.milestone_repo.get_milestone_by_id(
            milestone_id=milestone_id,
        )
        if not milestone:
            raise MilestoneNotFoundError("Milestone not found")
        return milestone