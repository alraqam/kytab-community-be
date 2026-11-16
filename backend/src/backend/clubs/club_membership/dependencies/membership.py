from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.clubs.club_membership.managers.block import ClubBlockedManager
from src.backend.clubs.club_membership.managers.invitation import ClubInvitationManager
from src.backend.clubs.club_membership.managers.invite_link import ClubInviteLinkManager
from src.backend.clubs.club_membership.managers.membership import ClubMembershipManager
from src.backend.clubs.club_membership.managers.requests import ClubJoinRequestManager
from src.backend.clubs.club_membership.models.membership import ClubInvitation, ClubJoinRequest, ClubBlocked, \
    ClubInviteLink
from src.backend.clubs.clubs.dependencies.club import get_club_or_404
from src.backend.clubs.clubs.models.club import Club
from src.backend.core.dependencies import get_db


async def get_membership_manager(
        session: AsyncSession = Depends(get_db)
) -> ClubMembershipManager:
    """FastAPI dependency that provides a ClubMembershipManager instance.

    Args:
        session: Async SQLAlchemy session injected by get_db.

    Returns:
        ClubMembershipManager bound to the current session.
    """
    return ClubMembershipManager(session)

async def get_invitation_manager(
        session: AsyncSession = Depends(get_db)
) -> ClubInvitationManager:
    """FastAPI dependency that provides a ClubInvitationManager instance.

    Args:
        session: Async SQLAlchemy session injected by get_db.

    Returns:
        ClubInvitationManager bound to the current session.
    """
    return ClubInvitationManager(session)

async def get_invitation_or_404(
        invitation_id: int,
        manager: ClubInvitationManager = Depends(get_invitation_manager)
) ->  ClubInvitation:
    """FastAPI dependency that fetches an invitation by ID or raises if not found.

    Args:
        invitation_id: Invitation ID from the path parameter.
        manager: ClubInvitationManager injected by get_invitation_manager.

    Returns:
        ClubInvitation instance.

    Raises:
        InvitationNotFoundError: When no invitation with the given ID exists.
    """
    return await manager.get_invitation_by_id(invitation_id)


async def get_join_request_manager(
        session: AsyncSession = Depends(get_db)
) -> ClubJoinRequestManager:
    """FastAPI dependency that provides a ClubJoinRequestManager instance.

    Args:
        session: Async SQLAlchemy session injected by get_db.

    Returns:
        ClubJoinRequestManager bound to the current session.
    """
    return ClubJoinRequestManager(session)

async def get_join_request_or_404(
        join_request_id: int,
        manager: ClubJoinRequestManager = Depends(get_join_request_manager)
) -> ClubJoinRequest:
    """FastAPI dependency that fetches a join request by ID or raises if not found.

    Args:
        join_request_id: Join request ID from the path parameter.
        manager: ClubJoinRequestManager injected by get_join_request_manager.

    Returns:
        ClubJoinRequest instance.

    Raises:
        JoinRequestNotFound: When no join request with the given ID exists.
    """
    return await manager.get_request_by_id(join_request_id)


async def get_club_blocked_manager(
        session: AsyncSession = Depends(get_db)
) -> ClubBlockedManager:
    """FastAPI dependency that provides a ClubBlockedManager instance.

    Args:
        session: Async SQLAlchemy session injected by get_db.

    Returns:
        ClubBlockedManager bound to the current session.
    """
    return ClubBlockedManager(session)

async def get_club_blocked_or_404(
        block_id: int,
        manager: ClubBlockedManager = Depends(get_club_blocked_manager)
) -> ClubBlocked:
    """FastAPI dependency that fetches a club block record by ID or raises if not found.

    Args:
        block_id: Block ID from the query parameter.
        manager: ClubBlockedManager injected by get_club_blocked_manager.

    Returns:
        ClubBlocked instance.

    Raises:
        ClubBlockNotFoundError: When no block with the given ID exists.
    """
    return await manager.get_block_by_id(block_id)


async def get_invite_link_manager(
        session: AsyncSession = Depends(get_db)
) -> ClubInviteLinkManager:
    """FastAPI dependency that provides a ClubInviteLinkManager instance.

    Args:
        session: Async SQLAlchemy session injected by get_db.

    Returns:
        ClubInviteLinkManager bound to the current session.
    """
    return ClubInviteLinkManager(session)

async def get_invite_link_or_404(
        link_id: int,
        club: Club = Depends(get_club_or_404),
        manager: ClubInviteLinkManager = Depends(get_invite_link_manager)
) -> ClubInviteLink:
    """FastAPI dependency that fetches one of a club's invite links by ID or raises if not found.

    Args:
        link_id: Invite link ID from the path parameter.
        club: Club resolved from the path, which the link must belong to.
        manager: ClubInviteLinkManager injected by get_invite_link_manager.

    Returns:
        ClubInviteLink instance.

    Raises:
        InviteLinkNotFoundError: When no link of this club matches the ID.
    """
    return await manager.get_link_by_id(club, link_id)
