from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.clubs.voting.repositories.vote_poll import VotePollRepository
from src.backend.clubs.club_membership.permissions.membership import is_club_member, can_view_club
from src.backend.clubs.clubs.managers.club import ClubManager
from src.backend.core.storage import StorageService
from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.voting.exceptions.voting import VotingClosedError, UserVoteExistsError, PollVoteNotFoundError, \
    PollCandidateNotFound
from src.backend.clubs.voting.repositories.poll_candidate import PollCandidateRepository
from src.backend.clubs.voting.services.poll import is_poll_open
from src.backend.clubs.voting.models.voting import VotingPoll, PollVote
from src.backend.clubs.voting.schemas.voting import CreatePollVote
from src.backend.identity.auth.models.auth import User
from src.backend.identity.users.managers.user import UserManager



class VotePollManager:
    """Handles business logic for poll voting operations."""

    def __init__(
            self,
            session: AsyncSession
    ):
        """
        Args:
            session: Async SQLAlchemy session.
        """
        self.session = session
        self.vote_repo = VotePollRepository(session)
        self.candidate_repo = PollCandidateRepository(session)
        self.club_manager = ClubManager(session, StorageService())
        self.user_manager = UserManager(session)

    async def vote(
            self,
            user: User,
            club: Club,
            poll: VotingPoll,
            request: CreatePollVote
    ) -> PollVote:
        """Casts a vote for a candidate in a poll.

        Args:
            user: Authenticated club member casting the vote.
            club: Club owning the poll.
            poll: VotingPoll instance to vote in.
            request: CreatePollVote payload with candidate_id.

        Returns:
            Newly created PollVote instance.

        Raises:
            NotClubMemberError: When the user is not a member of a public club.
            ClubAccessDeniedError: When the user is not a member of a private or
                secret club (indistinguishable from the club not existing).
            VotingClosedError: When the poll is already closed.
            UserVoteExistsError: When the user has already voted in this poll.
        """
        await is_club_member(club, user, self.session)
        if not is_poll_open(poll):
            raise VotingClosedError("Voting is closed")
        candidate = await self.candidate_repo.get_poll_candidate_by_id(request.candidate_id)
        if not candidate or candidate.poll_id != poll.id:
            raise PollCandidateNotFound("Candidate not found in this poll")

        try:
            response = await self.vote_repo.vote(
                poll_id=poll.id,
                user_id=user.id,
                candidate_id=request.candidate_id
            )
            await self.session.commit()
            return await self.vote_repo.get_poll_vote_by_id(response.id)
        except IntegrityError:
            raise UserVoteExistsError("You already voted")

    async def get_poll_votes(
            self,
            club: Club,
            user: User,
            poll: VotingPoll,
    ) -> list[PollVote]:
        """Returns all votes cast in a voting poll.

        Args:
            club: Club owning the poll.
            user: Authenticated club member requesting the votes.
            poll: VotingPoll instance whose votes are listed.

        Returns:
            List of PollVote instances.

        Raises:
            NotClubMemberError: When a non-staff user is not a member of a public club.
            ClubAccessDeniedError: When a non-staff user is not a member of a private or
                secret club (indistinguishable from the club not existing).
        """
        await can_view_club(club, user, self.session, viewed=f"votes of poll {poll.id}")

        votes = await self.vote_repo.get_poll_votes(
            poll_id=poll.id,
        )
        return votes

    async def get_poll_vote_by_id(
            self,
            vote_id: int,
    ) -> PollVote:
        """Fetches a poll vote by ID, raising an error if not found.

        Args:
            vote_id: ID of the poll vote.

        Returns:
            PollVote instance.

        Raises:
            PollVoteNotFoundError: When no vote with the given ID exists.
        """
        vote = await self.vote_repo.get_poll_vote_by_id(
            vote_id=vote_id,
        )
        if not vote:
            raise PollVoteNotFoundError("Poll vote not found")
        return vote

