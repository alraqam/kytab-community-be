from fastapi import APIRouter, Depends, status
from fastapi_utils.cbv import cbv

from src.backend.clubs.clubs.dependencies.club import get_club_or_404
from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.voting.dependencies.voting import get_poll_nomination_manager, get_voting_poll_or_404, \
    get_poll_nomination_or_404
from src.backend.clubs.voting.managers.poll_nomination import PollNominationManager
from src.backend.clubs.voting.models.voting import VotingPoll, PollNomination
from src.backend.clubs.voting.schemas.voting import GetPollNomination, CreatePollNomination
from src.backend.identity.auth.dependencies.auth import get_current_user
from src.backend.identity.auth.models.auth import User
from src.backend.core.responses import error_responses

router = APIRouter(
    prefix="/{poll_id}/nomination",
    tags=["nominations"]
)

@cbv(router)
class PollNominationRouter:
    """CBV router for members proposing books for a poll and moderators reviewing them."""

    manager: PollNominationManager = Depends(get_poll_nomination_manager)
    club: Club = Depends(get_club_or_404)
    user: User = Depends(get_current_user)
    poll: VotingPoll = Depends(get_voting_poll_or_404)

    @router.post(
        "/",
        summary="nominating a book for the poll",
        response_model=GetPollNomination,
        status_code=status.HTTP_201_CREATED,
        responses=error_responses(400, 401, 403, 404, 409),
    )
    async def create_nomination(
            self,
            request: CreatePollNomination,
    ):
        """Proposes a book for the poll; a moderator approves it before it becomes a candidate."""
        result = await self.manager.create_nomination(self.user, self.club, self.poll, request)
        return result

    @router.get(
        "/",
        summary="getting poll nominations",
        response_model=list[GetPollNomination],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 403, 404),
    )
    async def get_poll_nominations(
            self,
    ):
        """Lists the poll's nominations, oldest first."""
        result = await self.manager.get_poll_nominations(self.user, self.club, self.poll)
        return result

    @router.put(
        "/{nomination_id}/approve",
        summary="approving a nomination",
        response_model=GetPollNomination,
        status_code=status.HTTP_200_OK,
        responses=error_responses(400, 401, 403, 404, 409),
    )
    async def approve_nomination(
            self,
            nomination: PollNomination = Depends(get_poll_nomination_or_404),
    ):
        """Approves a nomination and adds the book to the poll as a candidate."""
        result = await self.manager.review_nomination(self.user, self.club, self.poll, nomination, True)
        return result

    @router.put(
        "/{nomination_id}/reject",
        summary="rejecting a nomination",
        response_model=GetPollNomination,
        status_code=status.HTTP_200_OK,
        responses=error_responses(400, 401, 403, 404, 409),
    )
    async def reject_nomination(
            self,
            nomination: PollNomination = Depends(get_poll_nomination_or_404),
    ):
        """Rejects a nomination."""
        result = await self.manager.review_nomination(self.user, self.club, self.poll, nomination, False)
        return result
