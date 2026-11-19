from datetime import datetime, timedelta, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.clubs.club_membership.managers.block import ClubBlockedManager
from src.backend.clubs.club_membership.exceptions.membership import UnavailableRequestError, JoinRequestNotFound, \
    ClubAccessDeniedError, DuplicateJoinRequestError, JoinRequestLimitError
from src.backend.clubs.club_membership.models.membership import ClubJoinRequest
from src.backend.clubs.club_membership.repository.requests import ClubJoinRequestRepository
from src.backend.clubs.club_membership.schemas.membership import SendJoinRequest, JoinRequestStatus
from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.clubs.schemas.club import ClubTypes
from src.backend.clubs.club_membership.managers.membership import ClubMembershipManager
from src.backend.clubs.club_membership.permissions.membership import is_owner_or_moderator, ensure_not_archived
from src.backend.clubs.clubs.managers.club import ClubManager
from src.backend.core.storage import StorageService
from src.backend.identity.auth.models.auth import User
from src.backend.identity.users.managers.user import UserManager
from src.backend.notifications.managers.notification import NotificationManager
from src.backend.notifications.schemas.notification import NotificationCategory, NotificationObjectType
from src.backend.clubs.clubs.repository.club import ClubRepository
from src.backend.notifications.messages import NotificationKind


# A user may send at most this many join requests to one club per 24 hours (withdrawn and
# rejected ones count), so withdrawing and resending cannot be used to spam the moderators.
MAX_JOIN_REQUESTS_PER_DAY = 3


class ClubJoinRequestManager:
    """Handles business logic for club join request lifecycle."""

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
        self.membership_manager = ClubMembershipManager(session)
        self.club_blocked_manager = ClubBlockedManager(session)
        self.request_repo = ClubJoinRequestRepository(session)
        self.club_repo = ClubRepository(session)
        self.notification_manager = NotificationManager(session)

    async def send_join_request(
            self,
            user: User,
            request: SendJoinRequest
    ) -> ClubJoinRequest | None:
        """Sends a join request to a private club, or joins directly if the club is public.

        Args:
            user: User requesting to join.
            request: SendJoinRequest payload with the target club_id.

        Returns:
            ClubJoinRequest instance for private clubs; None if the club is public (direct join).

        Raises:
            AlreadyClubMemberError: When the user is already a member.
            ClubAccessDeniedError: When the club is secret (invite only) or archived; shown as not found.
            MemberBlockedError: When the user is banned from the club.
            DuplicateJoinRequestError: When the user already has a pending request to this club.
            JoinRequestLimitError: When the user sent MAX_JOIN_REQUESTS_PER_DAY requests to this club in 24 hours.
        """
        club = await self.club_manager.get_club_by_id(request.club_id)
        membership = await self.membership_manager.get_user_club_membership(club, user)
        # FR-CLB-02/21: secret clubs are invite only and must look nonexistent to strangers.
        if club.club_type == ClubTypes.secret:
            raise ClubAccessDeniedError("Club not found")
        ensure_not_archived(club)
        await self.club_blocked_manager.is_blocked_member(club.id, user.id)

        if club.club_type == ClubTypes.public:
            await self.membership_manager.join_public_club(user, club)
            return None

        # Requests to one club take turns: the pending check and the daily limit see concurrent sends.
        await self.club_repo.lock(club)
        if await self.request_repo.get_user_pending_request(club.id, user.id):
            raise DuplicateJoinRequestError("You already have a pending request; withdraw it to send a new one")
        since = datetime.now(timezone.utc) - timedelta(days=1)
        if await self.request_repo.count_user_requests_since(club.id, user.id, since) >= MAX_JOIN_REQUESTS_PER_DAY:
            raise JoinRequestLimitError("Too many join requests to this club today; try again tomorrow")

        join_request = await self.request_repo.create_request(
            club_id=club.id,
            user_id=user.id,
            answer=request.answer,
        )

        await self.session.commit()

        owners_and_moderators = await self.membership_manager.get_club_owner_moderator(club)
        recipients = []
        for membership in owners_and_moderators:
            recipients.append(await self.user_manager.get_user_by_id(membership.user_id))
        await self.notification_manager.notify_many(
            recipients,
            category=NotificationCategory.join_request,
            kind=NotificationKind.join_requested,
            params={"user": user.username, "club": club.name},
            actor_id=user.id,
            object_type=NotificationObjectType.join_request,
            object_id=join_request.id,
            club_id=club.id,
        )
        return await self.request_repo.get_request_by_id(join_request.id)

    async def accept_join_request(
            self,
            user: User,
            join_request: ClubJoinRequest
    ) -> None:
        """Accepts a pending join request and adds the requester to the club.

        Args:
            user: Club owner or moderator accepting the request.
            join_request: ClubJoinRequest instance to accept.

        Raises:
            IsNotClubOwnerError: When the user is not an owner or moderator.
            UnavailableRequestError: When the request is not pending or has expired.
        """
        club = await self.club_manager.get_club_by_id(join_request.club_id)
        is_owner_or_moderator(club, user.id)

        if join_request.status != JoinRequestStatus.pending or join_request.expires_at <= datetime.now():
            raise UnavailableRequestError("Join request is unavailable")

        await self.request_repo.update_request_status(
            request=join_request,
            status=JoinRequestStatus.accepted,
        )
        member = await self.user_manager.get_user_by_id(join_request.user_id)
        await self.membership_manager.join_club(member, club)
        await self.session.commit()

        await self.notification_manager.notify(
            member,
            category=NotificationCategory.join_approval,
            kind=NotificationKind.join_approved,
            params={"club": club.name},
            object_type=NotificationObjectType.join_request,
            object_id=join_request.id,
            club_id=club.id,
        )

    async def reject_join_request(
            self,
            user: User,
            join_request: ClubJoinRequest
    ) -> None:
        """Rejects a pending join request; requires owner or moderator role.

        Args:
            user: Club owner or moderator rejecting the request.
            join_request: ClubJoinRequest instance to reject.

        Raises:
            IsNotClubOwnerError: When the user is not an owner or moderator.
            UnavailableRequestError: When the request is not pending or has expired.
        """
        club = await self.club_manager.get_club_by_id(join_request.club_id)
        is_owner_or_moderator(club, user.id)

        if join_request.status != JoinRequestStatus.pending or join_request.expires_at <= datetime.now():
            raise UnavailableRequestError("Join request is unavailable")

        await self.request_repo.update_request_status(
            request=join_request,
            status=JoinRequestStatus.rejected,
        )
        await self.session.commit()

        member = await self.user_manager.get_user_by_id(join_request.user_id)
        await self.notification_manager.notify(
            member,
            category=NotificationCategory.join_approval,
            kind=NotificationKind.join_declined,
            params={"club": club.name},
            object_type=NotificationObjectType.join_request,
            object_id=join_request.id,
            club_id=club.id,
        )

    async def withdraw_join_request(
            self,
            user: User,
            join_request: ClubJoinRequest
    ) -> None:
        """Lets the requester take back their pending request (they may send a new one later).

        Args:
            user: User withdrawing the request.
            join_request: ClubJoinRequest to withdraw.

        Raises:
            JoinRequestNotFound: When the request belongs to someone else (shown as not found).
            UnavailableRequestError: When the request is no longer pending.
        """
        if join_request.user_id != user.id:
            raise JoinRequestNotFound("Join request not found")
        if join_request.status != JoinRequestStatus.pending:
            raise UnavailableRequestError("Join request is unavailable")
        await self.request_repo.update_request_status(
            request=join_request,
            status=JoinRequestStatus.withdrawn,
        )
        await self.session.commit()

    async def get_request_by_id(
            self,
            request_id: int
    ) -> ClubJoinRequest:
        """Fetches a join request by ID, raising an error if not found.

        Args:
            request_id: ID of the join request.

        Returns:
            ClubJoinRequest instance.

        Raises:
            JoinRequestNotFound: When no request with the given ID exists.
        """
        join_request = await self.request_repo.get_request_by_id(request_id)
        if not join_request:
            raise JoinRequestNotFound("Join request not found")
        return join_request

    async def get_club_requests(
            self,
            user: User,
            club: Club
    ) -> list[ClubJoinRequest]:
        """Returns all pending, non-expired join requests for a club; requires owner or moderator.

        Args:
            user: Authenticated user requesting the list.
            club: Club whose join requests are listed.

        Returns:
            List of pending ClubJoinRequest instances.

        Raises:
            IsNotClubOwnerError: When the user is not an owner or moderator.
        """
        is_owner_or_moderator(club, user.id)
        requests = await self.request_repo.get_club_requests(club.id)
        return requests

    async def get_user_requests(
            self,
            user: User
    ) -> list[ClubJoinRequest]:
        """Returns the current user's pending, non-expired join requests.

        Args:
            user: Authenticated user.

        Returns:
            List of pending ClubJoinRequest instances.
        """
        return await self.request_repo.get_user_requests(user.id)
