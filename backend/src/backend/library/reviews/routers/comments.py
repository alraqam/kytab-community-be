from fastapi import APIRouter, Depends, status
from fastapi_utils.cbv import cbv

from src.backend.catalog.books.dependencies.work import get_work_or_404
from src.backend.catalog.books.models.book import Work
from src.backend.identity.auth.dependencies.auth import get_current_user
from src.backend.identity.auth.models.auth import User
from src.backend.library.reviews.dependencies.review import get_review_or_404, get_review_comment_manager, \
    get_review_comment_or_404
from src.backend.library.reviews.managers.comments import ReviewCommentManager
from src.backend.library.reviews.models.review import Review, ReviewComment
from src.backend.library.reviews.schemas.review import GetReviewComment, CreateReviewComment, UpdateReviewComment
from src.backend.core.responses import error_responses

router = APIRouter(
    prefix="/{review_id}/comments",
    tags=["review_comments"]
)

@cbv(router)
class ReviewCommentRouter:
    """CBV router for review comments: create, update, delete, and retrieval."""

    comment_manager: ReviewCommentManager = Depends(get_review_comment_manager)
    review: Review = Depends(get_review_or_404)
    work: Work = Depends(get_work_or_404)

    @router.post(
        "/",
        summary="creating comment for review",
        response_model=GetReviewComment,
        status_code=status.HTTP_201_CREATED,
        responses=error_responses(401, 404),
    )
    async def create_comment(
            self,
            request: CreateReviewComment,
            user: User = Depends(get_current_user),
    ):
        """Creates a comment on the review."""
        result = await self.comment_manager.create_comment(user, self.review, request)
        return result

    @router.put(
        "/{comment_id}",
        summary="updating review comment",
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 403, 404),
    )
    async def update_comment(
            self,
            request: UpdateReviewComment,
            comment: ReviewComment = Depends(get_review_comment_or_404),
            user: User = Depends(get_current_user),
    ):
        """Updates a review comment's text."""
        await self.comment_manager.update_comment(user, comment, request)

    @router.delete(
        "/{comment_id}",
        summary="deleting review comment",
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 403, 404),
    )
    async def delete_comment(
            self,
            comment: ReviewComment = Depends(get_review_comment_or_404),
            user: User = Depends(get_current_user),
    ):
        """Deletes a review comment."""
        await self.comment_manager.delete_comment(user, comment)

    @router.get(
        "/",
        summary="getting review comments",
        response_model=list[GetReviewComment],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 404),
    )
    async def get_review_comments(self):
        """Lists all comments on the review."""
        result = await self.comment_manager.get_review_comments(self.review)
        return result

    @router.get(
        "/{comment_id}",
        summary="getting review comment by id",
        response_model=GetReviewComment,
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 404),
    )
    async def get_comment_by_id(
            self,
            comment: ReviewComment = Depends(get_review_comment_or_404),
    ):
        """Fetches a single review comment by ID."""
        return comment