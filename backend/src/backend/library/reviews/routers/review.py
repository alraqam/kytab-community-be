from fastapi import APIRouter, Depends, status
from fastapi_filter import FilterDepends
from fastapi_utils.cbv import cbv

from src.backend.catalog.books.dependencies.work import get_work_or_404
from src.backend.identity.auth.dependencies.auth import get_current_user, get_current_user_or_none
from src.backend.identity.auth.models.auth import User
from src.backend.catalog.books.models.book import Work
from src.backend.library.reviews.dependencies.review import get_review_manager, get_review_or_404
from src.backend.library.reviews.filters.review import ReviewFilter
from src.backend.library.reviews.managers.review import ReviewManager
from src.backend.library.reviews.models.review import Review
from src.backend.library.reviews.schemas.review import GetReview, CreateReview, UpdateReview
from src.backend.core.responses import error_responses

router = APIRouter(
    prefix="/{work_id}/reviews",
)

@cbv(router)
class ReviewRouter:
    """CBV router for book reviews: create, update, delete, and retrieval."""

    manager: ReviewManager = Depends(get_review_manager)
    viewer: User | None = Depends(get_current_user_or_none)
    work: Work = Depends(get_work_or_404)

    @router.post(
        "/",
        summary="creating review",
        response_model=GetReview,
        tags=["reviews"],
        status_code=status.HTTP_201_CREATED,
        responses=error_responses(400, 401, 404),
    )
    async def create_review(
            self,
            request: CreateReview,
            user: User = Depends(get_current_user),
    ):
        """Creates a new review for the book."""
        result = await self.manager.create_review(user, self.work, request)
        return result

    @router.put(
        "/{review_id}",
        summary="updating review",
        tags=["reviews"],
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 403, 404),
    )
    async def update_review(
            self,
            request: UpdateReview,
            review: Review = Depends(get_review_or_404),
            user: User = Depends(get_current_user),
    ):
        """Updates a review's rating, text, and/or spoiler flag."""
        await self.manager.update_review(user, review, request)

    @router.delete(
        "/{review_id}",
        summary="deleting review",
        tags=["reviews"],
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 403, 404),
    )
    async def delete_review(
            self,
            review: Review = Depends(get_review_or_404),
            user: User = Depends(get_current_user),
    ):
        """Deletes a review."""
        await self.manager.delete_review(user, review)

    @router.get(
        "/",
        summary="getting book reviews",
        response_model=list[GetReview],
        tags=["reviews"],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 404),
    )
    async def get_work_reviews(
            self,
            filters: ReviewFilter = FilterDepends(ReviewFilter)
    ):
        """Lists reviews for the book, optionally filtered and sorted. Open to guests."""
        result = await self.manager.get_work_reviews(filters, self.work, self.viewer)
        return result

    @router.get(
        "/average",
        summary="getting average book rating",
        tags=["reviews"],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 404),
    )
    async def get_average_rating(self) -> float:
        """Returns the book's average rating across its reviews."""
        result = await self.manager.get_average_rating(self.work)
        return result

    @router.get(
        "/{review_id}",
        summary="getting review by id",
        response_model=GetReview,
        tags=["reviews"],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 404),
    )
    async def get_review_by_id(
            self,
            review_id: int
    ):
        """Fetches a single review by ID."""
        result = await self.manager.get_review_by_id(review_id)
        return result


