from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.catalog.books.managers.work import WorkManager
from src.backend.clubs.club_membership.permissions.membership import is_owner_or_moderator, can_view_club, \
    is_club_member
from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.voting.services.poll import is_poll_open
from src.backend.clubs.voting.exceptions.voting import VotingClosedError, CandidateInPollError, \
    PollNominationNotFoundError, NominationExistsError, NominationReviewedError
from src.backend.clubs.voting.models.voting import VotingPoll, PollNomination
from src.backend.clubs.voting.repositories.poll_candidate import PollCandidateRepository
from src.backend.clubs.voting.repositories.poll_nomination import PollNominationRepository
from src.backend.clubs.voting.schemas.voting import CreatePollNomination, NominationStatus
from src.backend.identity.auth.models.auth import User


class PollNominationManager:
    """Handles business logic for members proposing books and moderators reviewing them."""

    def __init__(
            self,
            session: AsyncSession
    ):
        """
        Args:
            session: Async SQLAlchemy session.
        """
        self.session = session
        self.nomination_repo = PollNominationRepository(session)
        self.candidate_repo = PollCandidateRepository(session)
        self.work_manager = WorkManager(session)

    async def create_nomination(
            self,
            user: User,
            club: Club,
            poll: VotingPoll,
            request: CreatePollNomination
    ) -> PollNomination:
        """Proposes a book for the poll; any club member may do this while the poll is open.

        Args:
            user: Club member proposing the book.
            club: Club owning the poll.
            poll: VotingPoll instance the book is proposed for.
            request: CreatePollNomination payload with work_id.

        Returns:
            Newly created PollNomination instance.

        Raises:
            NotClubMemberError: When the user is not a member of a public club.
            ClubAccessDeniedError: When the user is not a member of a private or secret club.
            VotingClosedError: When the poll is already closed.
            CandidateInPollError: When the book is already a candidate in the poll.
            NominationExistsError: When the book was already nominated for the poll.
        """
        await is_club_member(club, user, self.session)

        if not is_poll_open(poll):
            raise VotingClosedError("Voting is closed")

        work = await self.work_manager.get_work_by_id(request.work_id)
        if await self.nomination_repo.get_candidate_by_work(poll.id, work.id):
            raise CandidateInPollError("Candidate is already in poll")

        try:
            response = await self.nomination_repo.create_nomination(
                poll_id=poll.id,
                work_id=work.id,
                nominated_by_id=user.id,
            )
            await self.session.commit()
        except IntegrityError:
            raise NominationExistsError("Book is already nominated for this poll")
        return await self.nomination_repo.get_nomination_by_id(response.id)

    async def get_poll_nominations(
            self,
            user: User,
            club: Club,
            poll: VotingPoll,
    ) -> list[PollNomination]:
        """Returns all nominations for a poll.

        Args:
            user: User requesting the list.
            club: Club owning the poll.
            poll: VotingPoll instance whose nominations are listed.

        Returns:
            List of PollNomination instances, oldest first.
        """
        await can_view_club(club, user, self.session, viewed=f"nominations of poll {poll.id}")
        return await self.nomination_repo.get_poll_nominations(poll.id)

    async def get_nomination_by_id(
            self,
            poll: VotingPoll,
            nomination_id: int,
    ) -> PollNomination:
        """Fetches one of the poll's nominations by ID.

        Args:
            poll: VotingPoll the nomination must belong to.
            nomination_id: ID of the nomination.

        Returns:
            PollNomination instance.

        Raises:
            PollNominationNotFoundError: When no nomination of this poll matches the ID.
        """
        nomination = await self.nomination_repo.get_nomination_by_id(nomination_id)
        if not nomination or nomination.poll_id != poll.id:
            raise PollNominationNotFoundError("Nomination not found")
        return nomination

    async def review_nomination(
            self,
            user: User,
            club: Club,
            poll: VotingPoll,
            nomination: PollNomination,
            approve: bool,
    ) -> PollNomination:
        """Approves a nomination (adding the book as a candidate) or rejects it; requires owner or moderator role.

        Args:
            user: Club owner or moderator reviewing the nomination.
            club: Club owning the poll.
            poll: VotingPoll instance the nomination belongs to.
            nomination: PollNomination instance to review.
            approve: True to approve, False to reject.

        Returns:
            The updated PollNomination instance.

        Raises:
            IsNotClubOwnerError: When the user is not an owner or moderator.
            VotingClosedError: When the poll is already closed.
            NominationReviewedError: When the nomination was already approved or rejected.
        """
        is_owner_or_moderator(club, user.id)

        if not is_poll_open(poll):
            raise VotingClosedError("Voting is closed")

        if nomination.status != NominationStatus.pending:
            raise NominationReviewedError("Nomination was already reviewed")

        if not approve:
            await self.nomination_repo.update_nomination_status(nomination, NominationStatus.rejected)
        else:
            candidate = await self.nomination_repo.get_candidate_by_work(poll.id, nomination.work_id)
            if not candidate:
                candidate = await self.candidate_repo.create_poll_candidate(
                    poll_id=poll.id,
                    work_id=nomination.work_id,
                )
            await self.nomination_repo.update_nomination_status(
                nomination, NominationStatus.approved, candidate_id=candidate.id
            )
        await self.session.commit()
        return await self.nomination_repo.get_nomination_by_id(nomination.id)
