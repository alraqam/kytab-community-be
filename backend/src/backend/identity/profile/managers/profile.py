from uuid import uuid4

from fastapi import UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.catalog.books.repository.genre import GenreRepository

from src.backend.identity.follow.managers.follow import FollowManager
from src.backend.core.services import is_valid_url, validate_image_upload
from src.backend.core.storage import StorageService
from src.backend.identity.auth.models.auth import User
from src.backend.identity.auth.services.security import PasswordService
from src.backend.identity.profile.exceptions.profile import InvalidGenreError
from src.backend.identity.profile.exceptions.profile import ProfileNotFoundError, PrivateProfileError, InvalidAvatarUrlError, \
    InvalidLinkUrlError
from src.backend.identity.profile.models.profile import Profile
from src.backend.identity.profile.repository.profile import ProfileRepository
from src.backend.identity.profile.schemas.profile import CreateProfile, ProfileVisibilityEnum, \
    UpdateProfile, UpdateProfileVisibility, GetUserHandle, GetPersonName
from src.backend.identity.users.exceptions.user import UserNotFoundError
from src.backend.identity.users.repository.user import UserRepository


class ProfileManager:
    """Handles business logic for user profile management."""

    def __init__(
            self,
            session: AsyncSession,
            storage: StorageService,
    ):
        self.session = session
        self.storage = storage
        self.profile_repo = ProfileRepository(session)
        self.genre_repo = GenreRepository(session)
        self.user_repo = UserRepository(session)
        self.password_service = PasswordService()
        self.follow_manager = FollowManager(session)

    async def create(
            self,
            request: CreateProfile
    ) -> Profile:
        """Creates a new profile for a user.

        Args:
            request: CreateProfile payload with user_id and fullname.

        Returns:
            Newly created Profile instance.
        """
        profile = await self.profile_repo.create(request.user_id, request.fullname)
        return profile

    async def get_names(
            self,
            user_ids: list[int],
    ) -> list[GetPersonName]:
        """Returns display names and avatars for several users.

        Names and avatars are shown next to posts, members and reviews, so they are
        visible to everyone; the rest of the profile keeps its visibility rules.

        Args:
            user_ids: IDs of the users to look up (duplicates are ignored).

        Returns:
            One GetPersonName per user that has a profile.
        """
        profiles = await self.profile_repo.get_profiles_by_users(sorted(set(user_ids)))
        return [
            GetPersonName(
                user_id=p.user_id,
                username=p.username,
                fullname=p.fullname,
                avatar=self.storage.presigned_url(p.avatar),
            )
            for p in profiles
        ]

    async def get_profile_by_user(
            self,
            user: User
    ) -> Profile:
        """Fetches the profile belonging to the given user.

        Args:
            user: User whose profile to fetch.

        Returns:
            Matching Profile instance.

        Raises:
            ProfileNotFoundError: When the user has no profile.
        """
        profile = await self.profile_repo.get_profile_by_user(user.id)
        if not profile:
            raise ProfileNotFoundError("Profile not found")
        return profile

    async def get_user_handle(
            self,
            username: str
    ) -> GetUserHandle:
        """Resolves a username (with or without "@") to the user's ID.

        Args:
            username: Username to look up.

        Returns:
            GetUserHandle with the user's ID and username.

        Raises:
            UserNotFoundError: When no active account has that username.
        """
        user = await self.user_repo.get_user_by_username(username.strip().lstrip("@").lower())
        if not user or user.is_deleted:
            raise UserNotFoundError("User not found")
        return GetUserHandle(user_id=user.id, username=user.username)

    async def get_profile(
            self,
            user: User,
            get_user: User
    ) -> Profile:
        """Fetches another user's profile, enforcing visibility rules.

        Args:
            user: User requesting to view the profile.
            get_user: User whose profile is being requested.

        Returns:
            Matching Profile instance.

        Raises:
            PrivateProfileError: When the profile's visibility is private.
        """
        if get_user.is_deleted:
            raise UserNotFoundError("User not found")
        profile = await self.get_profile_by_user(get_user)
        if user.id == get_user.id:
            return profile
        if profile.visibility == ProfileVisibilityEnum.private:
            raise PrivateProfileError("Private profile error")

        if profile.visibility == ProfileVisibilityEnum.followers_only:
            await self.follow_manager.is_following_user(user.id, profile.user_id)
        return profile

    async def update_avatar(
            self,
            user: User,
            file: UploadFile
    ) -> None:
        """Uploads a new avatar image and replaces the user's stored avatar.

        Args:
            user: User whose avatar to update.
            file: Uploaded avatar image.

        Raises:
            InvalidAvatarUrlError: When the image has an unsupported type or exceeds the size limit.
        """
        profile = await self.get_profile_by_user(user)

        content, extension = await validate_image_upload(file, InvalidAvatarUrlError)

        old_avatar = profile.avatar
        key = f"avatars/{user.id}/{uuid4().hex}{extension}"
        await self.storage.upload(key, content, file.content_type)

        await self.profile_repo.update_avatar(
            profile=profile,
            avatar=key
        )
        await self.session.commit()

        if old_avatar:
            await self.storage.delete(old_avatar)

    async def update_profile(
            self,
            user: User,
            request: UpdateProfile
    ) -> None:
        """Updates the current user's profile fields after validating link URLs.

        Args:
            user: User whose profile to update.
            request: UpdateProfile payload with the fields to change.

        Raises:
            InvalidLinkUrlError: When any provided link is not a valid HTTP/HTTPS URL.
        """
        profile = await self.get_profile_by_user(user)

        if any(not is_valid_url(link) for link in request.links or ()):
            raise InvalidLinkUrlError("Invalid link url")

        favorite_genres = request.favorite_genres
        if favorite_genres is not None:
            favorite_genres = await self._catalog_genre_names(favorite_genres)

        await self.profile_repo.update_profile(
            profile=profile,
            fullname=request.fullname,
            bio=request.bio,
            favorite_genres=favorite_genres,
            links=request.links,
        )
        await self.session.commit()

    async def _catalog_genre_names(
            self,
            names: list[str],
    ) -> list[str]:
        """Maps favorite genres to the catalog's genres (case-insensitive), keeping the order sent.

        Profiles store genre names, but only names of genres that exist in the catalog, in
        their catalog spelling; duplicates are dropped.

        Args:
            names: Genre names as sent by the client.

        Returns:
            Catalog genre names.

        Raises:
            InvalidGenreError: When a name is not a catalog genre.
        """
        wanted = [name.strip().lower() for name in names]
        catalog = {genre.name.lower(): genre.name for genre in await self.genre_repo.get_by_names_ci(names)}
        unknown = [name for name, key in zip(names, wanted) if key not in catalog]
        if unknown:
            raise InvalidGenreError(f"Unknown genre: {unknown[0]}")
        return list(dict.fromkeys(catalog[key] for key in wanted))

    async def update_visibility(
            self,
            user: User,
            request: UpdateProfileVisibility
    ) -> None:
        """Updates the current user's profile visibility setting.

        Args:
            user: User whose profile visibility to update.
            request: UpdateProfileVisibility payload with the new visibility value.
        """
        profile = await self.get_profile_by_user(user)

        await self.profile_repo.update_visibility(
            profile=profile,
            visibility=request.visibility
        )
        await self.session.commit()
