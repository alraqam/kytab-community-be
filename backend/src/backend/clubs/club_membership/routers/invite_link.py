from fastapi import APIRouter, Depends, status
from fastapi_utils.cbv import cbv

from src.backend.clubs.club_membership.dependencies.membership import get_invite_link_manager, get_invite_link_or_404
from src.backend.clubs.club_membership.managers.invite_link import ClubInviteLinkManager
from src.backend.clubs.club_membership.models.membership import ClubInviteLink
from src.backend.clubs.club_membership.schemas.membership import GetInviteLink, CreateInviteLink, to_get_invite_link
from src.backend.clubs.clubs.dependencies.club import get_club_or_404
from src.backend.clubs.clubs.models.club import Club
from src.backend.identity.auth.dependencies.auth import get_current_user
from src.backend.identity.auth.models.auth import User
from src.backend.core.responses import error_responses


router = APIRouter(
    prefix="/{club_id}/invite-link",
    tags=["invite links"]
)

@cbv(router)
class ClubInviteLinkRouter:
    """CBV router for managing a club's shareable invite links."""

    manager: ClubInviteLinkManager = Depends(get_invite_link_manager)
    user: User = Depends(get_current_user)
    club: Club = Depends(get_club_or_404)

    @router.post(
        "/",
        summary="creating invite link",
        response_model=GetInviteLink,
        status_code=status.HTTP_201_CREATED,
        responses=error_responses(401, 403, 404),
    )
    async def create_link(
            self,
            request: CreateInviteLink
    ):
        """Creates an invite link with an optional expiry and usage limit."""
        result = await self.manager.create_link(self.user, self.club, request)
        return to_get_invite_link(result)

    @router.get(
        "/",
        summary="getting club's invite links",
        response_model=list[GetInviteLink],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 403, 404),
    )
    async def get_club_links(
            self,
    ):
        """Lists the club's invite links, newest first."""
        result = await self.manager.get_club_links(self.user, self.club)
        return [to_get_invite_link(link) for link in result]

    @router.delete(
        "/{link_id}",
        summary="revoking invite link",
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 403, 404),
    )
    async def revoke_link(
            self,
            link: ClubInviteLink = Depends(get_invite_link_or_404)
    ):
        """Revokes an invite link so it can no longer be used."""
        await self.manager.revoke_link(self.user, self.club, link)
