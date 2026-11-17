from fastapi import APIRouter, Depends, status
from fastapi_utils.cbv import cbv

from src.backend.identity.auth.dependencies.auth import get_current_user
from src.backend.identity.auth.models.auth import User
from src.backend.identity.users.dependencies.user import get_user_or_404
from src.backend.library.reviews.dependencies.review import get_review_manager
from src.backend.library.reviews.managers.review import ReviewManager
from src.backend.library.reviews.schemas.review import GetReview
from src.backend.core.responses import error_responses

router = APIRouter(
    prefix="/reviews",
)

@cbv(router)
class UserReviewRouter:
    """CBV router for reviews by author: the current user's own and other users' (profile pages)."""

    manager: ReviewManager = Depends(get_review_manager)
    user: User = Depends(get_current_user)

    @router.get(
        "/my",
        summary="getting current user's reviews",
        response_model=list[GetReview],
        tags=["reviews"],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401),
    )
    async def get_my_reviews(self):
        """Lists the current user's reviews, newest first."""
        return await self.manager.get_user_reviews(self.user, self.user)

    @router.get(
        "/user/{user_id}",
        summary="getting user's reviews",
        response_model=list[GetReview],
        tags=["reviews"],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 403, 404),
    )
    async def get_user_reviews(
            self,
            get_user: User = Depends(get_user_or_404),
    ):
        """Lists a user's reviews for their profile, if the profile is visible to the current user."""
        return await self.manager.get_user_reviews(self.user, get_user)
