from fastapi import APIRouter, Depends, status
from fastapi_utils.cbv import cbv

from src.backend.clubs.club_membership.dependencies.membership import get_invite_link_manager
from src.backend.clubs.club_membership.managers.invite_link import ClubInviteLinkManager
from src.backend.clubs.club_membership.schemas.membership import GetInviteLanding, UseInviteLink, GetInviteLinkResult
from src.backend.identity.auth.dependencies.auth import get_current_user
from src.backend.identity.auth.models.auth import User
from src.backend.core.responses import error_responses


router = APIRouter(
    prefix="/invite-link",
    tags=["invite links"]
)

@cbv(router)
class InviteLinkCodeRouter:
    """CBV router for opening and using an invite link by its code."""

    manager: ClubInviteLinkManager = Depends(get_invite_link_manager)

    @router.get(
        "/{code}",
        summary="getting invite link landing",
        response_model=GetInviteLanding,
        status_code=status.HTTP_200_OK,
        responses=error_responses(404),
    )
    async def get_landing(
            self,
            code: str,
    ):
        """Returns what the invite landing page shows. Open to guests, so the link can be previewed before signing in."""
        return await self.manager.get_landing(code)

    @router.post(
        "/{code}/use",
        summary="joining club through invite link",
        response_model=GetInviteLinkResult,
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 404, 409),
    )
    async def use_link(
            self,
            code: str,
            request: UseInviteLink,
            user: User = Depends(get_current_user),
    ):
        """Joins the club (public and secret clubs) or sends a join request (private clubs)."""
        return await self.manager.use_link(user, code, request)
