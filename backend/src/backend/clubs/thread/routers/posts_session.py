from fastapi import APIRouter, Depends, status
from fastapi_utils.cbv import cbv

from src.backend.clubs.reading_session.dependencies.reading_session import get_reading_session_or_404, get_milestone_or_404
from src.backend.clubs.reading_session.models.reading_session import ReadingSession, Milestone
from src.backend.clubs.thread.dependencies.thread import get_post_manager, get_thread_session_or_404, get_post_session_or_404
from src.backend.clubs.thread.managers.posts import PostManager
from src.backend.clubs.thread.models.thread import Thread, Post
from src.backend.clubs.thread.schemas.thread import GetPost, CreatePost, UpdatePost, GetPostPartial
from src.backend.clubs.clubs.dependencies.club import get_club_or_404
from src.backend.clubs.clubs.models.club import Club
from src.backend.identity.auth.dependencies.auth import get_current_user
from src.backend.identity.auth.models.auth import User
from src.backend.core.responses import error_responses

router = APIRouter(
    prefix="/{thread_id}/post",
)

@cbv(router)
class PostSessionRouter:
    """CBV router for posts within a reading-session milestone thread: create, update, delete, spoiler-gated listing, and reveal."""

    manager: PostManager = Depends(get_post_manager)
    user: User = Depends(get_current_user)
    club: Club = Depends(get_club_or_404)
    reading_session: ReadingSession = Depends(get_reading_session_or_404)
    milestone: Milestone = Depends(get_milestone_or_404)
    thread: Thread = Depends(get_thread_session_or_404)

    @router.post(
        "/",
        summary="creating session thread post",
        response_model=GetPost,
        tags=["posts"],
        status_code=status.HTTP_201_CREATED,
        responses=error_responses(401, 403, 404, 409),
    )
    async def create_post(
            self,
            request: CreatePost
    ):
        """Creates a new post in the session milestone thread."""
        result = await self.manager.create_post(self.user, self.club, self.thread, request)
        return result

    @router.put(
        "/{post_id}",
        summary="update session post",
        tags=["posts"],
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 403, 404, 409),
    )
    async def update_post(
            self,
            request: UpdatePost,
            post: Post = Depends(get_post_session_or_404),
    ):
        """Updates a post in the session milestone thread."""
        await self.manager.update_post(self.user, self.thread, post, request)

    @router.delete(
        "/{post_id}",
        summary="deleting session post",
        tags=["posts"],
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 403, 404, 409),
    )
    async def delete_post(
            self,
            post: Post = Depends(get_post_session_or_404)
    ):
        """Deletes a post from the session milestone thread."""
        await self.manager.delete_post(self.user, self.club, self.thread, post)

    @router.get(
        "/",
        summary="getting session posts by user milestone reached",
        response_model=list[GetPost] | list[GetPostPartial],
        tags=["posts"],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 403, 404),
    )
    async def get_posts(
            self,
    ):
        """Lists posts in the thread, hiding spoiler content the user has not reached yet."""
        result = await self.manager.get_posts(self.club, self.thread, self.reading_session, self.milestone, self.user)
        return result

    @router.get(
        "/{post_id}/reveal",
        summary="getting and revealing post by id",
        response_model=GetPost,
        tags=["posts"],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 403, 404),
    )
    async def get_session_milestone_threads(
            self,
            post: Post = Depends(get_post_session_or_404),
    ):
        """Fetches and reveals a single post regardless of the user's milestone progress."""
        return await self.manager.reveal_post(self.club, self.user, self.thread, post)
