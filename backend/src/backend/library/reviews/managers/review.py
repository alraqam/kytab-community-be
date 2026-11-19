from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.identity.auth.models.auth import User
from src.backend.identity.users.dependencies.user import is_staff
from src.backend.catalog.books.models.book import Work
from src.backend.library.reviews.dependencies.review import is_review_owner
from src.backend.library.reviews.exceptions.review import ReviewNotFound, EmptyReviewError, \
    ReviewAlreadyExistsError
from src.backend.library.reviews.filters.review import ReviewFilter
from src.backend.library.reviews.models.review import Review
from src.backend.library.reviews.repositories.review import ReviewRepository
from src.backend.library.reviews.schemas.review import CreateReview, UpdateReview, GetReview
from src.backend.identity.profile.permissions.profile import ensure_profile_visible


class ReviewManager:
    """Handles business logic for reviews: creation, updates, deletion, and retrieval."""

    def __init__(
            self,
            session: AsyncSession
    ):
        self.session = session
        self.review_repo = ReviewRepository(session)

    async def create_review(
            self,
            user: User,
            work: Work,
            request: CreateReview
    ) -> Review:
        """Creates a new review for a work.

        Args:
            user: User creating the review.
            work: Work being reviewed.
            request: CreateReview payload with rating, text, and spoiler flag.

        Returns:
            Newly created Review instance.

        Raises:
            EmptyReviewError: When the review has neither a rating nor text.
            ReviewAlreadyExistsError: When the user has already reviewed this work.
        """
        if not request.rating and not request.text:
            raise EmptyReviewError("Review should contain either rating or text")

        # One review (and so one rating) per reader per work; editing goes through update.
        if await self.review_repo.get_user_review_for_work(work.id, user.id):
            raise ReviewAlreadyExistsError("You have already reviewed this book")

        result = await self.review_repo.create_review(
            work_id=work.id,
            user_id=user.id,
            rating=request.rating,
            text=request.text,
            contains_spoiler=request.contains_spoiler
        )
        await self.session.commit()
        return await self.review_repo.get_review_by_id(result.id)

    async def update_review(
            self,
            user: User,
            review: Review,
            request: UpdateReview
    ) -> None:
        """Updates a review's rating, text, and/or spoiler flag.

        Args:
            user: User requesting the update; must own the review.
            review: Review instance to update.
            request: UpdateReview payload with the fields to change.

        Raises:
            IsNotReviewOwnerError: When the user did not create the review.
        """
        await is_review_owner(user, review)
        # Same rule as creating: a review keeps at least a rating or some text.
        if not request.rating and not request.text:
            raise EmptyReviewError("Review should contain either rating or text")
        changed = (review.rating, review.text, review.contains_spoiler) != (request.rating, request.text, request.contains_spoiler)
        await self.review_repo.update_review(review, request.rating, request.text, request.contains_spoiler)
        if changed:
            await self.review_repo.update_is_edited(review, True)
        await self.session.commit()

    async def delete_review(
            self,
            user: User,
            review: Review,
    ) -> None:
        """Deletes a review owned by the given user.

        Args:
            user: User requesting the deletion; must own the review.
            review: Review instance to delete.

        Raises:
            IsNotReviewOwnerError: When the user did not create the review.
        """
        await is_review_owner(user, review)
        await self.review_repo.delete_review(review)
        await self.session.commit()

    async def admin_delete_review(
            self,
            user: User,
            review: Review,
    ) -> None:
        """Deletes a review on behalf of platform staff (admin or platform moderator), regardless of ownership.

        Args:
            user: User requesting the deletion; must be an admin or platform moderator.
            review: Review instance to delete.

        Raises:
            PermissionDeniedError: When the user is not an admin or platform moderator.
        """
        await is_staff(user)
        await self.review_repo.delete_review(review)
        await self.session.commit()


    async def get_work_reviews(
            self,
            filters: ReviewFilter,
            work: Work,
            viewer: User | None = None,
    ) -> list[GetReview]:
        """Lists reviews for a work matching the given filters, with like and comment counts.

        Args:
            filters: ReviewFilter with search, rating, and ordering criteria.
            work: Work to list reviews for.
            viewer: Signed-in user, for "liked by me"; None for guests.

        Returns:
            List of GetReview payloads.
        """
        result = await self.review_repo.get_work_reviews(work.id, filters)
        return await self.to_review_views(list(result), viewer)

    async def get_user_reviews(
            self,
            viewer: User,
            user: User,
    ) -> list[GetReview]:
        """Lists a user's reviews for their profile (or the viewer's own), newest first.

        Args:
            viewer: User looking at the reviews.
            user: Author of the reviews.

        Returns:
            List of GetReview payloads.

        Raises:
            PrivateProfileError: When the author's profile is private.
            NotUserFollowerError: When the profile is followers-only and the viewer does not follow the author.
        """
        await ensure_profile_visible(viewer, user, self.session)
        result = await self.review_repo.get_user_reviews(user.id)
        return await self.to_review_views(result, viewer)

    async def to_review_views(
            self,
            reviews: list[Review],
            viewer: User | None,
    ) -> list[GetReview]:
        """Builds review responses with whether the viewer liked each one.

        Args:
            reviews: Review instances to serialize.
            viewer: Signed-in user, or None for guests.

        Returns:
            List of GetReview payloads in the same order.
        """
        liked = await self.review_repo.get_liked_review_ids(viewer.id, [r.id for r in reviews]) if viewer else set()
        views = []
        for review in reviews:
            view = GetReview.model_validate(review, from_attributes=True)
            view.liked_by_me = review.id in liked
            views.append(view)
        return views

    async def get_review_by_id(
            self,
            review_id: int,
    ) -> Review:
        """Fetches a single review by ID.

        Args:
            review_id: ID of the review to fetch.

        Returns:
            Matching Review instance.

        Raises:
            ReviewNotFound: When no review matches the ID.
        """
        result = await self.review_repo.get_review_by_id(review_id)
        if not result:
            raise ReviewNotFound("Review not found")
        return result

    async def get_average_rating(
            self,
            work: Work,
    ) -> float:
        """Computes the average rating across a work's reviews.

        Args:
            work: Work to compute the average rating for.

        Returns:
            Average rating across the work's reviews, or 0 if none have a rating.
        """
        result = await self.review_repo.get_work_reviews(work.id)
        ratings = [r.rating for r in result if r.rating is not None]  # text-only reviews have no rating
        return sum(ratings) / len(ratings) if ratings else 0

