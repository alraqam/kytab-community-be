from datetime import datetime, timezone
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.clubs.club_membership.managers.membership import ClubMembershipManager
from src.backend.clubs.reading_session.exceptions.reading_session import DateInPastError
from src.backend.clubs.voting.managers.poll_candidate import PollCandidateManager
from src.backend.clubs.voting.managers.vote_poll import VotePollManager
from src.backend.clubs.voting.repositories.voting_poll import VotingPollRepository
from src.backend.clubs.club_membership.permissions.membership import is_owner_or_moderator, can_view_club
from src.backend.clubs.clubs.managers.club import ClubManager
from src.backend.core.storage import StorageService
from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.voting.exceptions.voting import VotingClosedError, ActivePollAlreadyExistsError, ActivePollError, \
    ActivePollsNotFoundError, PollNotFoundError
from src.backend.clubs.voting.models.voting import VotingPoll
from src.backend.clubs.voting.schemas.voting import VotingStatus, CreateVotingPoll, UpdateVotingPoll
from src.backend.identity.auth.models.auth import User
from src.backend.identity.users.managers.user import UserManager
from src.backend.notifications.managers.notification import NotificationManager
from src.backend.notifications.schemas.notification import NotificationCategory, NotificationObjectType
from src.backend.notifications.messages import NotificationKind


class VotingPollManager:
    """Handles business logic for voting poll lifecycle and results."""

    def __init__(
            self,
            session: AsyncSession
    ):
        """
        Args:
            session: Async SQLAlchemy session.
        """
        self.session = session
        self.poll_repo = VotingPollRepository(session)
        self.club_manager = ClubManager(session, StorageService())
        self.user_manager = UserManager(session)
        self.votes_manager = VotePollManager(session)
        self.candidate_manager = PollCandidateManager(session)
        self.membership_manager = ClubMembershipManager(session)
        self.notification_manager = NotificationManager(session)

    async def _notify_other_members(
            self,
            user: User,
            club: Club,
            category: str,
            kind: NotificationKind,
            params: dict,
            object_type: str,
            object_id: int,
    ) -> None:
        memberships = await self.membership_manager.get_memberships(club, user)
        recipients = [
            await self.user_manager.get_user_by_id(membership.user_id)
            for membership in memberships
            if membership.user_id != user.id
        ]
        await self.notification_manager.notify_many(
            recipients,
            category=category,
            kind=kind,
            params=params,
            object_type=object_type,
            object_id=object_id,
            club_id=club.id,
            actor_id=user.id,
        )

    async def create_poll(
            self,
            user: User,
            club: Club,
            request: CreateVotingPoll
    ) -> VotingPoll:
        """Creates a new voting poll for the club; requires owner or moderator role.

        Args:
            user: Club owner or moderator creating the poll.
            club: Club for which the poll is created.
            request: CreateVotingPoll payload with title, optional description, and closes_at datetime.

        Returns:
            Newly created VotingPoll instance.

        Raises:
            IsNotClubOwnerError: When the user is not an owner or moderator.
            DateInPastError: When the closes_at date is in the past.
            ActivePollAlreadyExistsError: When the club already has an active poll.
        """
        is_owner_or_moderator(club, user.id)

        if request.closes_at <= datetime.now(timezone.utc):
            raise DateInPastError("Chosen date is in past")

        exists = await self.poll_repo.get_active_poll(club.id)
        if exists:
            raise ActivePollAlreadyExistsError("Active poll already exists")

        response = await self.poll_repo.create_voting_poll(
            club_id=club.id,
            created_by_id=user.id,
            title=request.title,
            closes_at=request.closes_at,
            description=request.description,
        )

        await self.session.commit()

        await self._notify_other_members(
            user, club,
            category=NotificationCategory.poll_opening,
            kind=NotificationKind.poll_opened,
            params={"club": club.name},
            object_type=NotificationObjectType.poll,
            object_id=response.id,
        )
        return await self.poll_repo.get_poll_by_id(response.id)

    async def update_voting_poll(
            self,
            user: User,
            club: Club,
            poll: VotingPoll,
            request: UpdateVotingPoll,
    ) -> None:
        """Updates the closing datetime of a voting poll.

        Args:
            user: Club owner or moderator updating the poll.
            club: Club owning the poll.
            poll: VotingPoll instance to update.
            request: UpdateVotingPoll payload with new closes_at datetime.

        Raises:
            IsNotClubOwnerError: When the user is not an owner or moderator.
            VotingClosedError: When the poll is already closed.
            DateInPastError: When the new closes_at date is in the past.
        """
        is_owner_or_moderator(club, user.id)

        if poll.status == VotingStatus.closed:
            raise VotingClosedError("Voting is closed")

        if request.closes_at <= datetime.now(timezone.utc):
            raise DateInPastError("Chosen date is in past")

        await self.poll_repo.update_voting_poll(
            poll=poll,
            closes_at=request.closes_at
        )
        await self.session.commit()

    async def close_voting_poll(
            self,
            user: User,
            club: Club,
            poll: VotingPoll,
    ) -> None:
        """Closes an active voting poll.

        Args:
            user: Club owner or moderator closing the poll.
            club: Club owning the poll.
            poll: VotingPoll instance to close.

        Raises:
            IsNotClubOwnerError: When the user is not an owner or moderator.
        """
        is_owner_or_moderator(club, user.id)
        if poll.status == VotingStatus.closed:
            raise VotingClosedError("Poll is already closed")  

        await self.poll_repo.update_voting_poll_status(
            poll=poll,
            status=VotingStatus.closed
        )
        await self.session.commit()

        await self._notify_other_members(
            user, club,
            category=NotificationCategory.poll_closing,
            kind=NotificationKind.poll_closed,
            params={"club": club.name},
            object_type=NotificationObjectType.poll,
            object_id=poll.id,
        )

    async def delete_voting_poll(
            self,
            user: User,
            club: Club,
            poll: VotingPoll,
    ) -> None:
        """Deletes a non-active voting poll.

        Args:
            user: Club owner or moderator deleting the poll.
            club: Club owning the poll.
            poll: VotingPoll instance to delete.

        Raises:
            IsNotClubOwnerError: When the user is not an owner or moderator.
            ActivePollError: When the poll is currently active.
        """
        is_owner_or_moderator(club, user.id)

        if poll.status == VotingStatus.active:
            raise ActivePollError("Active voting polls can not be deleted")

        await self.poll_repo.delete_voting_poll(
            poll=poll,
        )
        await self.session.commit()

    async def get_active_poll(
            self,
            user: User,
            club: Club,
    ) -> VotingPoll:
        """Returns the club's currently active voting poll.

        Args:
            user: Authenticated club member requesting the poll.
            club: Club whose active poll is retrieved.

        Returns:
            Active VotingPoll instance.

        Raises:
            NotClubMemberError: When a non-staff user is not a member of a public club.
            ClubAccessDeniedError: When a non-staff user is not a member of a private or
                secret club (indistinguishable from the club not existing).
            ActivePollsNotFoundError: When no active poll exists for the club.
        """
        await can_view_club(club, user, self.session, viewed="active poll")

        poll = await self.poll_repo.get_active_poll(
            club_id=club.id,
        )
        if not poll:
            raise ActivePollsNotFoundError("Active polls not found in this club")
        return poll

    async def get_club_polls(
            self,
            user: User,
            club: Club,
    ) -> list[VotingPoll]:
        """Returns all voting polls for a club.

        Args:
            user: Authenticated club member requesting the polls.
            club: Club whose polls are listed.

        Returns:
            List of VotingPoll instances.

        Raises:
            NotClubMemberError: When a non-staff user is not a member of a public club.
            ClubAccessDeniedError: When a non-staff user is not a member of a private or
                secret club (indistinguishable from the club not existing).
        """
        await can_view_club(club, user, self.session, viewed="polls")

        polls = await self.poll_repo.get_club_polls(
            club_id=club.id,
        )
        return polls

    async def get_poll_by_id(
            self,
            poll_id: int,
    ) -> VotingPoll:
        """Fetches a voting poll by ID, raising an error if not found.

        Args:
            poll_id: ID of the voting poll.

        Returns:
            VotingPoll instance.

        Raises:
            PollNotFoundError: When no poll with the given ID exists.
        """
        poll = await self.poll_repo.get_poll_by_id(
            poll_id=poll_id,
        )
        if not poll:
            raise PollNotFoundError("Poll not found")
        return poll

    async def get_poll_results(
            self,
            user: User,
            club: Club,
            poll: VotingPoll,
    ) -> list[dict]:
        """Returns vote counts per candidate with work_id for the given poll.

        Args:
            user: Authenticated club member requesting results.
            club: Club owning the poll.
            poll: VotingPoll instance whose results are computed.

        Returns:
            List of dicts with candidate_id, work_id, and vote_count.
        """
        votes = await self.votes_manager.get_poll_votes(club, user, poll)
        candidates = await self.candidate_manager.get_poll_candidates(club, user, poll)

        vote_counts: dict[int, int] = {}
        for vote in votes:
            vote_counts[vote.candidate_id] = vote_counts.get(vote.candidate_id, 0) + 1

        return [
            {
                "candidate_id": c.id,
                "work_id": c.work_id,
                "work_title": c.work_title,
                "vote_count": vote_counts.get(c.id, 0),
            }
            for c in candidates
        ]

    async def confirm_winner(
            self,
            user: User,
            club: Club,
            poll: VotingPoll,
    ) -> list[int]:
        """Returns the candidate ID(s) with the highest vote count.

        Args:
            user: Authenticated club member requesting the winner.
            club: Club owning the poll.
            poll: VotingPoll instance whose winner is determined.

        Returns:
            List of candidate IDs that share the maximum vote count.
        """
        results = await self.get_poll_results(user, club, poll)
        if not results:
            return []
        max_count = max(r["vote_count"] for r in results)
        return [r["candidate_id"] for r in results if r["vote_count"] == max_count]

