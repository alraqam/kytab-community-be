from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.identity.users.exceptions.user import UserNotFoundError

from src.backend.identity.auth.models.auth import User
from src.backend.identity.blocked_users.exceptions.blocked_user import BlockedUserError
from src.backend.identity.blocked_users.managers.blocked_user import BlockedUserManager
from src.backend.identity.follow.exceptions.follow import UserAlreadyFollowingError, NotFollowOwnerError, FollowNotFoundError, \
    NotUserFollowerError, FollowRequestNotFoundError, FollowRequestExistsError
from src.backend.identity.follow.models.follow import Follow, FollowRequest
from src.backend.identity.follow.repository.follow import FollowRepository
from src.backend.identity.follow.repository.follow_request import FollowRequestRepository
from src.backend.identity.follow.schemas.follow import CreateFollow, FollowState, GetFollowResult, GetFollow, \
    GetFollowRequest, GetFollowState
from src.backend.identity.profile.models.profile import Profile
from src.backend.identity.profile.permissions.profile import ensure_profile_visible
from src.backend.identity.profile.repository.profile import ProfileRepository
from src.backend.identity.users.repository.user import UserRepository
from src.backend.identity.profile.schemas.profile import ProfileVisibilityEnum
from src.backend.notifications.managers.notification import NotificationManager
from src.backend.notifications.schemas.notification import NotificationCategory
from src.backend.notifications.messages import NotificationKind


class FollowManager:
    """Handles follow business logic: following, unfollowing, and follower/following lookups."""

    def __init__(
            self,
            session: AsyncSession
    ):
        self.session = session
        self.follow_repo = FollowRepository(session)
        self.follow_request_repo = FollowRequestRepository(session)
        self.profile_repo = ProfileRepository(session)
        self.user_repo = UserRepository(session)
        self.block_manager = BlockedUserManager(session)
        self.notification_manager = NotificationManager(session)


    async def follow_user(
            self,
            user: User,
            request: CreateFollow,
    ) -> GetFollowResult:
        """Follows a user with a public profile at once; for followers-only and private
        profiles, sends a follow request the user approves or declines.

        Args:
            user: User who is following.
            request: CreateFollow payload with the ID of the user to follow.

        Returns:
            GetFollowResult with state "following" and the follow, or "requested" and the request.

        Raises:
            BlockedUserError: When the requesting user is blocked by the user to follow.
            UserAlreadyFollowingError: When the requesting user already follows that user.
            FollowRequestExistsError: When a request to that user is already waiting.
        """
        if not await self.user_repo.get_user_by_id(request.followed_id):
            raise UserNotFoundError("User not found")
        result = await self.block_manager.is_blocked_user(request.followed_id, user.id)
        if result:
            raise BlockedUserError("You are blocked by user")

        if await self.follow_repo.is_following_user(follower_id=user.id, followed_id=request.followed_id):
            raise UserAlreadyFollowingError("Already following this user")

        profile = await self.profile_repo.get_profile_by_user(request.followed_id)
        if profile and profile.visibility != ProfileVisibilityEnum.public:
            return await self._send_follow_request(user, request.followed_id)

        try:
            result = await self.follow_repo.follow_user(
                follower_id=user.id,
                followed_id=request.followed_id,
            )
            await self.session.commit()
        except IntegrityError:
            raise UserAlreadyFollowingError("Already following this user")
        follow = await self.follow_repo.get_follow_by_id(result.id)
        return GetFollowResult(state=FollowState.following, follow=GetFollow.model_validate(follow, from_attributes=True))

    async def _send_follow_request(
            self,
            user: User,
            target_id: int,
    ) -> GetFollowResult:
        """Creates a follow request and notifies the user being asked.

        Args:
            user: User asking to follow.
            target_id: ID of the user being asked.

        Returns:
            GetFollowResult with state "requested".

        Raises:
            FollowRequestExistsError: When a request to that user is already waiting.
        """
        try:
            follow_request = await self.follow_request_repo.create_request(requester_id=user.id, target_id=target_id)
            await self.session.commit()
        except IntegrityError:
            raise FollowRequestExistsError("Follow request already sent")

        target = await self.user_repo.get_user_by_id(target_id)
        if target:
            await self.notification_manager.notify(
                target,
                category=NotificationCategory.general,
                kind=NotificationKind.follow_requested,
                params={"user": user.username},
                actor_id=user.id,
            )
        follow_request = await self.follow_request_repo.get_request_by_id(follow_request.id)
        return GetFollowResult(state=FollowState.requested, request=await self.to_get_follow_request(follow_request))

    async def to_get_follow_request(
            self,
            follow_request: FollowRequest,
    ) -> GetFollowRequest:
        """Builds a GetFollowRequest response with the requester's full name.

        Args:
            follow_request: FollowRequest instance to serialize.

        Returns:
            GetFollowRequest response payload.
        """
        profile: Profile | None = await self.profile_repo.get_profile_by_user(follow_request.requester_id)
        return GetFollowRequest(
            id=follow_request.id,
            requester_id=follow_request.requester_id,
            requester_username=follow_request.requester_username,
            requester_fullname=profile.fullname if profile else None,
            target_id=follow_request.target_id,
            created_at=follow_request.created_at,
        )

    async def get_follow_state(
            self,
            user: User,
            other: User,
    ) -> GetFollowState:
        """Returns the user's relation to another user.

        Args:
            user: Current user.
            other: The other user.

        Returns:
            GetFollowState with "following", "requested" (a request is waiting), or "none".
        """
        if await self.follow_repo.is_following_user(follower_id=user.id, followed_id=other.id):
            state = FollowState.following
        elif await self.follow_request_repo.get_request(requester_id=user.id, target_id=other.id):
            state = FollowState.requested
        else:
            state = FollowState.none
        return GetFollowState(user_id=other.id, state=state)

    async def get_visible_followers(
            self,
            viewer: User,
            user: User,
    ) -> list[Follow]:
        """Lists a user's followers, if the viewer may see the user's profile.

        Args:
            viewer: User looking at the list.
            user: User whose followers are listed.

        Returns:
            List of Follow instances where the user is followed.

        Raises:
            PrivateProfileError: When the profile is private.
            NotUserFollowerError: When the profile is followers-only and the viewer does not follow the user.
        """
        await ensure_profile_visible(viewer, user, self.session)
        return await self.get_user_followers(user)

    async def get_visible_followings(
            self,
            viewer: User,
            user: User,
    ) -> list[Follow]:
        """Lists the users someone follows, if the viewer may see that person's profile.

        Args:
            viewer: User looking at the list.
            user: User whose followings are listed.

        Returns:
            List of Follow instances where the user is the follower.

        Raises:
            PrivateProfileError: When the profile is private.
            NotUserFollowerError: When the profile is followers-only and the viewer does not follow the user.
        """
        await ensure_profile_visible(viewer, user, self.session)
        return await self.get_user_followings(user)

    async def cancel_request(
            self,
            user: User,
            target: User,
    ) -> None:
        """Withdraws the user's waiting request to follow someone.

        Args:
            user: User who sent the request.
            target: User the request was sent to.

        Raises:
            FollowRequestNotFoundError: When no request to that user is waiting.
        """
        follow_request = await self.follow_request_repo.get_request(requester_id=user.id, target_id=target.id)
        if not follow_request:
            raise FollowRequestNotFoundError("Follow request not found")
        await self.follow_request_repo.delete_request(follow_request)
        await self.session.commit()

    async def get_incoming_requests(
            self,
            user: User,
    ) -> list[GetFollowRequest]:
        """Lists requests to follow the user, newest first.

        Args:
            user: User being asked.

        Returns:
            List of GetFollowRequest instances.
        """
        return [
            await self.to_get_follow_request(follow_request)
            for follow_request in await self.follow_request_repo.get_incoming_requests(user.id)
        ]

    async def review_request(
            self,
            user: User,
            request_id: int,
            approve: bool,
    ) -> None:
        """Approves (the requester starts following) or declines a request to follow the user.

        Args:
            user: User the request was sent to.
            request_id: ID of the follow request.
            approve: True to approve, False to decline.

        Raises:
            FollowRequestNotFoundError: When the request does not exist or was sent to someone else.
        """
        follow_request = await self.follow_request_repo.get_request_by_id(request_id)
        if not follow_request or follow_request.target_id != user.id:
            raise FollowRequestNotFoundError("Follow request not found")

        requester_id = follow_request.requester_id
        await self.follow_request_repo.delete_request(follow_request)
        if approve and not await self.follow_repo.is_following_user(follower_id=requester_id, followed_id=user.id):
            await self.follow_repo.follow_user(follower_id=requester_id, followed_id=user.id)
        await self.session.commit()

        if approve:
            requester = await self.user_repo.get_user_by_id(requester_id)
            if requester:
                await self.notification_manager.notify(
                    requester,
                    category=NotificationCategory.general,
                    kind=NotificationKind.follow_accepted,
                    params={"user": user.username},
                    actor_id=user.id,
                )

    async def unfollow(
            self,
            user: User,
            follow: Follow
    ) -> None:
        """Removes a follow relationship on behalf of its owner.

        Args:
            user: User requesting the unfollow.
            follow: Follow instance to remove.

        Raises:
            NotFollowOwnerError: When the requesting user does not own the follow relationship.
        """
        if user.id != follow.follower_id and user.id != follow.followed_id:
            raise NotFollowOwnerError("Only follow owners can unfollow")

        await self.follow_repo.unfollow(
            follow=follow
        )
        await self.session.commit()

    async def get_user_followers(
            self,
            user: User,
    ) -> list[Follow]:
        """Lists the users following the given user.

        Args:
            user: User whose followers to list.

        Returns:
            List of Follow instances where the given user is followed.
        """
        result = await self.follow_repo.get_user_followers(
            user_id=user.id,
        )
        return result

    async def get_user_followings(
            self,
            user: User,
    ) -> list[Follow]:
        """Lists the users the given user is following.

        Args:
            user: User whose followings to list.

        Returns:
            List of Follow instances where the given user is the follower.
        """
        result = await self.follow_repo.get_user_followings(
            user_id=user.id,
        )
        return result


    async def get_follow_by_id(
            self,
            follow_id: int
    ) -> Follow:
        """Fetches a single follow relationship by ID.

        Args:
            follow_id: ID of the follow relationship to fetch.

        Returns:
            Matching Follow instance.

        Raises:
            FollowNotFoundError: When no follow relationship matches the ID.
        """
        result = await self.follow_repo.get_follow_by_id(
            follow_id=follow_id,
        )
        if not result:
            raise FollowNotFoundError("Following not found")
        return result

    async def is_following_user(
            self,
            follower_id: int,
            followed_id: int,
    ) -> bool:
        """Checks whether one user follows another, raising if they do not.

        Args:
            follower_id: ID of the potential follower.
            followed_id: ID of the potentially followed user.

        Returns:
            True if the follow relationship exists.

        Raises:
            NotUserFollowerError: When the follow relationship does not exist.
        """
        result = await self.follow_repo.is_following_user(
            follower_id=follower_id,
            followed_id=followed_id,
        )
        if not result:
            raise NotUserFollowerError("Not user follower")
        return result