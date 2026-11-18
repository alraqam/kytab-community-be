from fastapi import APIRouter, Depends, status
from fastapi_utils.cbv import cbv

from src.backend.clubs.club_membership.dependencies.membership import get_club_blocked_manager, get_club_blocked_or_404
from src.backend.clubs.club_membership.managers.block import ClubBlockedManager
from src.backend.clubs.club_membership.models.membership import ClubBlocked
from src.backend.clubs.club_membership.schemas.membership import GetBlockedMember, CreateBlockedMember
from src.backend.clubs.clubs.dependencies.club import get_club_or_404
from src.backend.clubs.clubs.models.club import Club
from src.backend.identity.auth.dependencies.auth import get_current_user
from src.backend.identity.auth.models.auth import User
from src.backend.core.responses import error_responses


router = APIRouter(
    prefix="/{club_id}/block",
    tags=["blocks"]
)

@cbv(router)
class ClubBlockedRouter:
    """CBV router for club member blocking endpoints."""

    manager: ClubBlockedManager = Depends(get_club_blocked_manager)
    user: User = Depends(get_current_user)
    club: Club = Depends(get_club_or_404)

    @router.post(
        "/",
        summary="blocking user",
        response_model=GetBlockedMember,
        status_code=status.HTTP_201_CREATED,
        responses=error_responses(401, 403, 404, 409),
    )
    async def block_user(
            self,
            request: CreateBlockedMember
    ):
        """Blocks a user from the club and removes their membership."""
        result = await self.manager.block_user(self.user, self.club, request)
        return result

    @router.delete(
        "/",
        summary="deleting block/unblocking user",
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 403, 404),
    )
    async def delete_block(
            self,
            block: ClubBlocked = Depends(get_club_blocked_or_404)
    ):
        """Removes a block, unblocking the user from the club."""
        await self.manager.delete_block(self.user, self.club, block)

    @router.get(
        "/",
        summary="getting club's blocked",
        response_model=list[GetBlockedMember],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 404),
    )
    async def get_club_blocked(
            self,
    ):
        """Lists all users blocked from the club."""
        result = await self.manager.get_club_blocked(self.club, self.user)
        return result
