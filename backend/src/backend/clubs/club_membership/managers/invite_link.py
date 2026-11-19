import secrets

from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.clubs.club_membership.exceptions.membership import InviteLinkNotFoundError, \
    InviteLinkUnavailableError, IsNotClubOwnerError
from src.backend.clubs.club_membership.managers.block import ClubBlockedManager
from src.backend.clubs.club_membership.managers.membership import ClubMembershipManager
from src.backend.clubs.club_membership.managers.requests import ClubJoinRequestManager
from src.backend.clubs.club_membership.models.membership import ClubInviteLink
from src.backend.clubs.club_membership.permissions.membership import can_invite, get_user_role_in_club
from src.backend.clubs.club_membership.repository.invite_link import ClubInviteLinkRepository
from src.backend.clubs.club_membership.schemas.membership import CreateInviteLink, UseInviteLink, \
    InviteLinkStatus, InviteLinkResult, SendJoinRequest, MemberRole, GetInviteLanding, GetInviteLinkResult, \
    to_get_invite_link
from src.backend.clubs.clubs.managers.club import ClubManager
from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.clubs.schemas.club import ClubTypes, ClubCurrentBook, to_get_club
from src.backend.clubs.reading_session.repository.session import ReadingSessionRepository
from src.backend.core.storage import StorageService
from src.backend.identity.auth.models.auth import User

LANDING_MEMBER_NAMES = 5


class ClubInviteLinkManager:
    """Handles business logic for shareable club invite links."""

    def __init__(
            self,
            session: AsyncSession
    ):
        """
        Args:
            session: Async SQLAlchemy session.
        """
        self.session = session
        self.storage = StorageService()
        self.link_repo = ClubInviteLinkRepository(session)
        self.club_manager = ClubManager(session, self.storage)
        self.membership_manager = ClubMembershipManager(session)
        self.club_blocked_manager = ClubBlockedManager(session)
        self.join_request_manager = ClubJoinRequestManager(session)
        self.reading_session_repo = ReadingSessionRepository(session)

    async def _generate_code(self) -> str:
        """Generates an invite code that no other link uses.

        Returns:
            Unique URL-safe code.
        """
        code = secrets.token_urlsafe(6)
        while await self.link_repo.exists_code(code):
            code = secrets.token_urlsafe(6)
        return code

    async def create_link(
            self,
            user: User,
            club: Club,
            request: CreateInviteLink
    ) -> ClubInviteLink:
        """Creates an invite link for the club.

        Args:
            user: User creating the link; needs the right to invite (see can_invite).
            club: Club the link joins.
            request: CreateInviteLink payload with optional expiry and usage limit.

        Returns:
            Newly created ClubInviteLink instance.

        Raises:
            IsNotClubOwnerError: When the user may not invite to this club.
        """
        can_invite(club, user.id)

        link = await self.link_repo.create_link(
            club_id=club.id,
            created_by_id=user.id,
            code=await self._generate_code(),
            max_uses=request.max_uses,
            expires_in_days=request.expires_in_days,
        )
        await self.session.commit()
        return await self.link_repo.get_link_by_id(link.id)

    async def get_club_links(
            self,
            user: User,
            club: Club
    ) -> list[ClubInviteLink]:
        """Lists the club's invite links.

        Args:
            user: User requesting the list; needs the right to invite.
            club: Club whose links are listed.

        Returns:
            List of ClubInviteLink instances, newest first.

        Raises:
            IsNotClubOwnerError: When the user may not invite to this club.
        """
        can_invite(club, user.id)
        return await self.link_repo.get_club_links(club.id)

    async def get_link_by_id(
            self,
            club: Club,
            link_id: int
    ) -> ClubInviteLink:
        """Fetches one of the club's invite links by ID.

        Args:
            club: Club the link must belong to.
            link_id: ID of the invite link.

        Returns:
            ClubInviteLink instance.

        Raises:
            InviteLinkNotFoundError: When no link of this club matches the ID.
        """
        link = await self.link_repo.get_link_by_id(link_id)
        if not link or link.club_id != club.id:
            raise InviteLinkNotFoundError("Invite link not found")
        return link

    async def revoke_link(
            self,
            user: User,
            club: Club,
            link: ClubInviteLink
    ) -> None:
        """Revokes an invite link; allowed for the club's owner and moderators and the link's creator.

        Args:
            user: User revoking the link.
            club: Club the link belongs to.
            link: ClubInviteLink instance to revoke.

        Raises:
            IsNotClubOwnerError: When the user is neither a manager of the club nor the link's creator.
        """
        role = get_user_role_in_club(club, user.id)
        if role not in (MemberRole.club_owner, MemberRole.club_moderator) and link.created_by_id != user.id:
            raise IsNotClubOwnerError("Only club owner, moderator, or the link's creator can revoke it")

        if link.revoked_at is None:
            await self.link_repo.revoke_link(link)
            await self.session.commit()

    async def get_link_by_code(
            self,
            code: str
    ) -> ClubInviteLink:
        """Fetches an invite link by its code.

        Args:
            code: Code of the invite link.

        Returns:
            ClubInviteLink instance.

        Raises:
            InviteLinkNotFoundError: When no link matches the code.
        """
        link = await self.link_repo.get_link_by_code(code)
        if not link:
            raise InviteLinkNotFoundError("Invite link not found")
        return link

    async def get_landing(
            self,
            code: str
    ) -> GetInviteLanding:
        """Builds what the invite-link landing page shows. Expired, revoked, and used-up links
        still resolve, with that status, so the page can say why the link no longer works.

        Args:
            code: Code of the invite link.

        Returns:
            GetInviteLanding payload.

        Raises:
            InviteLinkNotFoundError: When no link matches the code, or its club is archived.
        """
        link = await self.get_link_by_code(code)
        club = await self.club_manager.get_club_by_id(link.club_id)
        if club.is_archived:
            raise InviteLinkNotFoundError("Invite link not found")

        sessions = await self.reading_session_repo.get_club_active_sessions(club.id)
        return GetInviteLanding(
            link=to_get_invite_link(link),
            club=to_get_club(club, self.storage.presigned_url(club.cover)),
            current_books=[
                ClubCurrentBook(
                    session_id=reading_session.id,
                    work_id=reading_session.work_id,
                    title=reading_session.work_title,
                    deadline=reading_session.deadline,
                )
                for reading_session in sessions
            ],
            member_names=[member.username for member in club.members if member.username][:LANDING_MEMBER_NAMES],
        )

    async def use_link(
            self,
            user: User,
            code: str,
            request: UseInviteLink
    ) -> GetInviteLinkResult:
        """Joins a club through an invite link.

        Public and secret clubs are joined directly; for private clubs a join request
        (with the answer to the join question) is sent to the club's managers.

        Args:
            user: User using the link.
            code: Code of the invite link.
            request: UseInviteLink payload with an optional join-question answer.

        Returns:
            GetInviteLinkResult: "member" when the user joined, "pending" when a request was sent.

        Raises:
            InviteLinkNotFoundError: When no link matches the code, or its club is archived.
            InviteLinkUnavailableError: When the link is expired, revoked, or used up.
            AlreadyClubMemberError: When the user is already a member.
            MemberBlockedError: When the user is blocked from the club.
            ClubMemberCapReachedError: When the club is full.
        """
        link = await self.get_link_by_code(code)
        if to_get_invite_link(link).status != InviteLinkStatus.active:
            raise InviteLinkUnavailableError("Invite link is no longer valid")

        club = await self.club_manager.get_club_by_id(link.club_id)
        if club.is_archived:
            raise InviteLinkNotFoundError("Invite link not found")

        # Claimed first, in the same transaction as the join: if joining fails the use is rolled back.
        if not await self.link_repo.claim_use(link):
            raise InviteLinkUnavailableError("Invite link is no longer valid")

        if club.club_type == ClubTypes.private:
            await self.join_request_manager.send_join_request(
                user,
                SendJoinRequest(club_id=club.id, answer=request.answer),
            )
            result = InviteLinkResult.pending
        else:
            await self.membership_manager.join_club(user, club)
            result = InviteLinkResult.member

        await self.session.commit()
        return GetInviteLinkResult(result=result)
