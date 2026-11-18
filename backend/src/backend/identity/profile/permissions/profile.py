from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.identity.users.exceptions.user import UserNotFoundError

from src.backend.identity.auth.models.auth import User
from src.backend.identity.follow.exceptions.follow import NotUserFollowerError
from src.backend.identity.follow.repository.follow import FollowRepository
from src.backend.identity.profile.exceptions.profile import PrivateProfileError
from src.backend.identity.profile.repository.profile import ProfileRepository
from src.backend.identity.profile.schemas.profile import ProfileVisibilityEnum


async def ensure_profile_visible(
        viewer: User,
        owner: User,
        session: AsyncSession,
) -> None:
    """Checks that the viewer may see the owner's profile data (clubs, follower lists).

    Everyone sees their own profile. Otherwise the same rules as GET /profile/{id} apply:
    private profiles are closed, followers-only profiles need the viewer to follow the owner.

    Args:
        viewer: User looking at the profile.
        owner: User whose profile is looked at.
        session: Async SQLAlchemy session.

    Raises:
        PrivateProfileError: When the profile is private.
        NotUserFollowerError: When the profile is followers-only and the viewer does not follow the owner.
    """
    if viewer.id == owner.id:
        return
    if owner.is_deleted:
        raise UserNotFoundError("User not found")
    profile = await ProfileRepository(session).get_profile_by_user(owner.id)
    if profile is None or profile.visibility == ProfileVisibilityEnum.public:
        return
    if profile.visibility == ProfileVisibilityEnum.private:
        raise PrivateProfileError("Private profile error")
    if not await FollowRepository(session).is_following_user(follower_id=viewer.id, followed_id=owner.id):
        raise NotUserFollowerError("Not user follower")
