from datetime import datetime
from enum import Enum

from pydantic import BaseModel


class CreateFollow(BaseModel):
    """Request payload for following another user."""

    followed_id: int

class GetFollow(BaseModel):
    """Response payload representing a follow relationship between two users."""

    id: int
    follower_id: int
    follower_username: str | None = None
    followed_id: int
    followed_username: str | None = None

class FollowState(str, Enum):
    """The current user's relation to another user."""

    none = "none"
    requested = "requested"
    following = "following"

class GetFollowRequest(BaseModel):
    """Response payload representing a pending follow request."""

    id: int
    requester_id: int
    requester_username: str | None = None
    requester_fullname: str | None = None
    target_id: int
    created_at: datetime

class GetFollowState(BaseModel):
    """The current user's relation to another user."""

    user_id: int
    state: FollowState

class GetFollowResult(BaseModel):
    """Result of following a user: followed at once (public profile) or a request was sent."""

    state: FollowState
    follow: GetFollow | None = None
    request: GetFollowRequest | None = None
