from fastapi import APIRouter, Depends, status
from fastapi_utils.cbv import cbv

from src.backend.identity.auth.dependencies.auth import get_current_user
from src.backend.identity.auth.models.auth import User
from src.backend.identity.follow.dependencies.follow import get_follow_manager, get_follow_or_404
from src.backend.identity.follow.managers.follow import FollowManager
from src.backend.identity.follow.models.follow import Follow
from src.backend.identity.follow.schemas.follow import GetFollow, CreateFollow, GetFollowResult, GetFollowState, \
    GetFollowRequest
from src.backend.identity.users.dependencies.user import get_user_or_404
from src.backend.core.responses import error_responses

router = APIRouter(
    prefix="/follow",
    tags=["follows"]
)

@cbv(router)
class FollowRouter:
    """CBV router for follow relationships: following, unfollowing, and listing followers/followings."""

    manager: FollowManager = Depends(get_follow_manager)
    user: User = Depends(get_current_user)

    @router.post(
        "/",
        summary="following user",
        response_model=GetFollowResult,
        status_code=status.HTTP_201_CREATED,
        responses=error_responses(401, 403, 409),
    )
    async def follow_user(
            self,
            request: CreateFollow
    ):
        """Follows a user with a public profile at once; otherwise sends a follow request."""
        result = await self.manager.follow_user(self.user, request)
        return result

    @router.delete(
        "/",
        summary="unfollowing user",
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 403, 404),
    )
    async def unfollow(
            self,
            follow: Follow = Depends(get_follow_or_404)
    ):
        """Removes a follow relationship."""
        await self.manager.unfollow(self.user, follow)

    @router.get(
        "/followers",
        summary="getting user's followers",
        response_model=list[GetFollow],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401),
    )
    async def get_user_followers(
            self,
    ):
        """Lists the current user's followers."""
        result = await self.manager.get_user_followers(self.user)
        return result

    @router.get(
        "/followings",
        summary="getting user's followings",
        response_model=list[GetFollow],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401),
    )
    async def get_user_followings(
            self,
    ):
        """Lists the users the current user is following."""
        result = await self.manager.get_user_followings(self.user)
        return result

    @router.get(
        "/status/{user_id}",
        summary="getting follow state with a user",
        response_model=GetFollowState,
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 404),
    )
    async def get_follow_state(
            self,
            other: User = Depends(get_user_or_404),
    ):
        """Returns whether the current user follows the user, has a request waiting, or neither."""
        return await self.manager.get_follow_state(self.user, other)

    @router.delete(
        "/request/{user_id}",
        summary="cancelling follow request",
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 404),
    )
    async def cancel_request(
            self,
            other: User = Depends(get_user_or_404),
    ):
        """Withdraws the current user's waiting request to follow the user."""
        await self.manager.cancel_request(self.user, other)

    @router.get(
        "/requests",
        summary="getting incoming follow requests",
        response_model=list[GetFollowRequest],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401),
    )
    async def get_incoming_requests(
            self,
    ):
        """Lists requests to follow the current user, newest first."""
        return await self.manager.get_incoming_requests(self.user)

    @router.put(
        "/requests/{request_id}/approve",
        summary="approving follow request",
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 404),
    )
    async def approve_request(
            self,
            request_id: int,
    ):
        """Approves a follow request; the requester starts following the current user."""
        await self.manager.review_request(self.user, request_id, True)

    @router.put(
        "/requests/{request_id}/decline",
        summary="declining follow request",
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 404),
    )
    async def decline_request(
            self,
            request_id: int,
    ):
        """Declines a follow request."""
        await self.manager.review_request(self.user, request_id, False)

    @router.get(
        "/user/{user_id}/followers",
        summary="getting another user's followers",
        response_model=list[GetFollow],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 403, 404),
    )
    async def get_other_user_followers(
            self,
            other: User = Depends(get_user_or_404),
    ):
        """Lists a user's followers, if their profile is visible to the current user."""
        return await self.manager.get_visible_followers(self.user, other)

    @router.get(
        "/user/{user_id}/followings",
        summary="getting another user's followings",
        response_model=list[GetFollow],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 403, 404),
    )
    async def get_other_user_followings(
            self,
            other: User = Depends(get_user_or_404),
    ):
        """Lists the users someone follows, if their profile is visible to the current user."""
        return await self.manager.get_visible_followings(self.user, other)
