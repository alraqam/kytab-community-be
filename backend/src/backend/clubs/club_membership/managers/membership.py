from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.clubs.club_membership.exceptions.membership import ClubOwnerError, PrivateClubError, ClubMemberCapReachedError
from src.backend.clubs.club_membership.managers.block import ClubBlockedManager
from src.backend.clubs.clubs.schemas.club import ClubTypes
from src.backend.clubs.clubs.schemas.club import ManageClubModerators
from src.backend.clubs.club_membership.exceptions.membership import AlreadyClubMemberError, NotClubMemberError, ClubModeratorError
from src.backend.clubs.club_membership.filters.membership import ClubMembersFilter
from src.backend.clubs.club_membership.models.membership import ClubMembership
from src.backend.clubs.club_membership.repository.membership import ClubMembershipRepository
from src.backend.clubs.club_membership.schemas.membership import MemberRole, ManageMember
from src.backend.clubs.club_membership.permissions.membership import is_owner_or_moderator, is_club_owner, can_view_club, \
    can_preview_club, ensure_not_archived
from src.backend.clubs.clubs.managers.club import ClubManager
from src.backend.clubs.clubs.repository.club import ClubRepository
from src.backend.core.storage import StorageService
from src.backend.clubs.clubs.models.club import Club
from src.backend.identity.auth.models.auth import User
from src.backend.identity.profile.permissions.profile import ensure_profile_visible
from src.backend.identity.users.managers.user import UserManager
from src.backend.notifications.managers.notification import NotificationManager
from src.backend.notifications.schemas.notification import NotificationCategory, NotificationObjectType
from src.backend.notifications.messages import NotificationKind


class ClubMembershipManager:
    """Handles business logic for club membership operations."""

    def __init__(
            self,
            session: AsyncSession
    ):
        """
        Args:
            session: Async SQLAlchemy session.
        """
        self.session = session
        self.club_manager = ClubManager(session, StorageService())
        self.user_manager = UserManager(session)
        self.membership_repo = ClubMembershipRepository(session)
        self.club_repo = ClubRepository(session)
        self.club_blocked_manager = ClubBlockedManager(session)
        self.notification_manager = NotificationManager(session)

    async def get_user_club_membership(
            self,
            club: Club,
            user: User
    ) -> ClubMembership:
        """Returns None if the user is not a member; raises if they already are.

        Args:
            club: Club to check membership for.
            user: User to check.

        Returns:
            None when the user is not a member.

        Raises:
            AlreadyClubMemberError: When the user is already a member of the club.
        """
        membership = await self.membership_repo.get_user_club_membership(club, user)
        if membership:
            raise AlreadyClubMemberError("Already a member of this club")
        return membership

    async def _ensure_under_member_cap(
            self,
            club: Club,
    ) -> None:
        """Verifies that a club has room for another member under its configured cap.

        Args:
            club: Club to check.

        Raises:
            ClubMemberCapReachedError: When the club is already at its member cap.
        """
        # Joins to one club take turns, so the count below already includes a concurrent join.
        await self.club_repo.lock(club)
        member_count = await self.membership_repo.count_memberships(club.id)
        if member_count >= club.member_cap:
            raise ClubMemberCapReachedError("This club has reached its member limit")

    async def join_public_club(
            self,
            user: User,
            club: Club,
    ) -> ClubMembership:
        """Adds a user to a club as a member; fails if already a member.

        Args:
            user: User to add to the club.
            club: Club to join.

        Returns:
            Newly created ClubMembership instance.

        Raises:
            AlreadyClubMemberError: When the user is already a member.
            ClubMemberCapReachedError: When the club is already at the member cap.
        """
        if club.club_type != ClubTypes.public:
            raise PrivateClubError("Can not join this club")
        ensure_not_archived(club)
        await self.get_user_club_membership(club, user)

        await self.club_blocked_manager.is_blocked_member(club.id, user.id)
        await self._ensure_under_member_cap(club)

        result = await self.membership_repo.create_membership(
            club_id=club.id,
            user_id=user.id,
            role=MemberRole.member
        )
        await self.session.commit()
        return await self.membership_repo.get_user_club_membership(club, user)

    async def join_club(
            self,
            user: User,
            club: Club,
    ) -> ClubMembership:
        """Adds a user to a club as a member, bypassing the public-club restriction.

        Used by invitation and join-request acceptance flows, where visibility
        was already established through a separate mechanism.

        Args:
            user: User to add to the club.
            club: Club to join.

        Returns:
            Newly created ClubMembership instance.

        Raises:
            AlreadyClubMemberError: When the user is already a member.
            MemberBlockedError: When the user is blocked from the club.
            ClubMemberCapReachedError: When the club is already at the member cap.
            ClubAccessDeniedError: When the club is archived.
        """
        ensure_not_archived(club)
        await self.get_user_club_membership(club, user)
        await self.club_blocked_manager.is_blocked_member(club.id, user.id)
        await self._ensure_under_member_cap(club)

        result = await self.membership_repo.create_membership(
            club_id=club.id,
            user_id=user.id,
            role=MemberRole.member
        )
        await self.session.commit()
        return await self.membership_repo.get_user_club_membership(club, user)


    async def leave_club(
            self,
            user: User,
            club: Club,
    ) -> None:
        """Removes the user from a club; fails if they are not a member.

        Args:
            user: User leaving the club.
            club: Club to leave.

        Raises:
            NotClubMemberError: When the user is not a member of the club.
        """
        membership = await self.membership_repo.get_user_club_membership(club, user)
        if not membership:
            raise NotClubMemberError("Not a club member")
        if membership.role == MemberRole.club_owner:
            raise ClubOwnerError("Before leaving club transfer the ownership")
        await self.membership_repo.delete_membership(membership)
        await self.session.commit()


    async def kick_member(
            self,
            user: User,
            club: Club,
            request: ManageMember
    ) -> None:
        """Removes a member from the club (FR-CLB-06).

        The owner may remove anyone but themselves; moderators may remove plain members only.

        Args:
            user: Authenticated user performing the kick.
            club: Club from which the member is removed.
            request: ManageMember payload with the target member's ID.

        Raises:
            IsNotClubOwnerError: When the user is not an owner or moderator.
            UserNotFoundError: When the target user does not exist.
            NotClubMemberError: When the target user is not a member.
            ClubModeratorError: When a moderator tries to remove another moderator.
            ClubOwnerError: When the target is the owner.
        """
        is_owner_or_moderator(club, user.id)

        club_owner = user.id == club.owner_id

        member = await self.user_manager.get_user_by_id(request.member_id)

        membership = await self.membership_repo.get_user_club_membership(club, member)
        if not membership:
            raise NotClubMemberError("Membership not found")

        if membership.role == MemberRole.club_moderator and not club_owner:
            raise ClubModeratorError("Only club owner can kick moderator")

        if membership.role == MemberRole.club_owner:
            raise ClubOwnerError("Club owner can not be kicked")

        await self.membership_repo.delete_membership(membership)
        await self.session.commit()

        await self.notification_manager.notify(
            member,
            category=NotificationCategory.general,
            kind=NotificationKind.member_removed,
            params={"club": club.name},
            club_id=club.id,
        )


    async def get_memberships(
            self,
            club: Club,
            user: User,
            filters: ClubMembersFilter | None = None
    ) -> list[ClubMembership]:
        """Returns all club memberships.

        Args:
            club: Club whose members are listed.
            filters: Optional ClubMembersFilter for filtering and sorting.

        Returns:
            List of ClubMembership instances.
        """
        await can_view_club(club, user, self.session, viewed="member list")
        memberships = await self.membership_repo.get_memberships(club, filters)
        return memberships

    async def get_user_memberships(
            self,
            user: User
    ) -> list[ClubMembership]:
        """Returns all club memberships for the given user.

        Args:
            user: User whose memberships are retrieved.

        Returns:
            List of ClubMembership instances.
        """
        memberships = await self.membership_repo.get_user_memberships(user)
        return memberships

    async def get_other_user_memberships(
            self,
            viewer: User,
            user: User
    ) -> list[ClubMembership]:
        """Returns a user's memberships for their profile; secret and archived clubs are left out.

        Args:
            viewer: User looking at the profile.
            user: User whose memberships are shown.

        Returns:
            List of ClubMembership instances.

        Raises:
            PrivateProfileError: When the profile is private.
            NotUserFollowerError: When the profile is followers-only and the viewer does not follow the user.
        """
        await ensure_profile_visible(viewer, user, self.session)
        return await self.membership_repo.get_user_listed_memberships(user.id)

    async def get_visible_owner_moderator(
            self,
            club: Club,
            viewer: User,
    ) -> list[ClubMembership]:
        """Returns the club's owner and moderators to someone allowed to see the club's preview.

        Secret clubs stay hidden from strangers (FR-CLB-21): they get "not found".

        Args:
            club: Club whose owner and moderators are listed.
            viewer: User asking.

        Returns:
            List of ClubMembership instances.

        Raises:
            ClubAccessDeniedError: When the viewer may not see the club.
        """
        await can_preview_club(club, viewer, self.session)
        return await self.get_club_owner_moderator(club)

    async def get_club_owner_moderator(
            self,
            club: Club
    ) -> list[ClubMembership]:
        """Returns club's owner and moderators for the given club.

        Args:
            club: Club whose memberships are retrieved.

        Returns:
            List of ClubMembership instances.
        """
        memberships = await self.membership_repo.get_club_owner_moderator(club)
        return memberships

    async def assign_moderator(
            self,
            club: Club,
            user: User,
            request: ManageClubModerators
    ) -> None:
        """Promotes a club member to the moderator role; requires owner.

        Args:
            club: Club instance.
            user: Authenticated user performing the action.
            request: ManageClubModerators payload with the target member's user_id.

        Raises:
            IsNotClubOwnerError: When the user is not an owner or moderator.
            UserNotFoundError: When the target user does not exist.
            NotClubMemberError: When the target user is not a member of the club.
        """
        is_club_owner(club, user)

        member = await self.user_manager.get_user_by_id(request.user_id)

        membership = await self.membership_repo.get_user_club_membership(club, member)
        if not membership:
            raise NotClubMemberError("Membership not found")

        if membership.role != MemberRole.member:
            raise ClubModeratorError("Only members can be promoted to moderators")

        await self.membership_repo.change_member_role(membership, MemberRole.club_moderator)
        await self.session.commit()

        await self.notification_manager.notify(
            member,
            category=NotificationCategory.general,
            kind=NotificationKind.moderator_assigned,
            params={"club": club.name},
            club_id=club.id,
        )

    async def remove_moderator(
            self,
            club: Club,
            user: User,
            request: ManageClubModerators
    ) -> None:
        """Demotes a club moderator back to the reader role; requires owner.

        Args:
            club: Club instance.
            user: Authenticated user performing the action.
            request: ManageClubModerators payload with the target member's user_id.

        Raises:
            IsNotClubOwnerError: When the user is not an owner or moderator.
            UserNotFoundError: When the target user does not exist.
            NotClubMemberError: When the target user is not a member of the club.
        """
        is_club_owner(club, user)

        member = await self.user_manager.get_user_by_id(request.user_id)

        membership = await self.membership_repo.get_user_club_membership(club, member)
        if not membership:
            raise NotClubMemberError("Membership not found")

        if membership.role != MemberRole.club_moderator:
            raise ClubModeratorError("Is not club moderator")

        await self.membership_repo.change_member_role(membership, MemberRole.member)
        await self.session.commit()

        await self.notification_manager.notify(
            member,
            category=NotificationCategory.general,
            kind=NotificationKind.moderator_removed,
            params={"club": club.name},
            club_id=club.id,
        )

    async def get_club_members(
            self,
            club: Club,
    ) -> list[ClubMembership]:
        """Returns all club memberships without checking the caller's own membership.

        Args:
            club: Club whose members are listed.

        Returns:
            List of ClubMembership instances.
        """
        memberships = await self.membership_repo.get_memberships(club)
        return memberships