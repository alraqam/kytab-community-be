import re

from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.clubs.reading_session.models.reading_session import ReadingSession, Milestone
from src.backend.clubs.thread.schemas.thread import GetPost, GetPostPartial
from src.backend.clubs.reading_session.managers.milestone import MilestoneManager
from src.backend.clubs.reading_session.managers.progress import MilestoneProgressManager
from src.backend.clubs.club_membership.permissions.membership import is_club_member, is_owner_or_moderator, can_view_club, \
    bypasses_spoiler_gate, get_user_role_in_club
from src.backend.clubs.club_membership.schemas.membership import MemberRole
from src.backend.clubs.thread.dependencies.thread import is_post_owner
from src.backend.clubs.thread.exceptions.thread import LockedThreadError, PostNotFoundError, PostNotInThreadError, \
    MilestoneNotReachedError
from src.backend.clubs.club_membership.repository.membership import ClubMembershipRepository
from src.backend.identity.blocked_users.repository.blocked_user import BlockedUsersRepository
from src.backend.clubs.reading_session.repository.progress import MilestoneProgressRepository
from src.backend.clubs.thread.managers.thread import ThreadManager
from src.backend.clubs.thread.models.thread import Post, Thread
from src.backend.clubs.thread.repository.posts import PostRepository
from src.backend.clubs.thread.schemas.thread import CreatePost, UpdatePost
from src.backend.clubs.clubs.managers.club import ClubManager
from src.backend.core.storage import StorageService
from src.backend.clubs.clubs.models.club import Club
from src.backend.identity.auth.models.auth import User
from src.backend.identity.users.dependencies.user import is_staff
from src.backend.identity.users.managers.user import UserManager
from src.backend.notifications.managers.notification import NotificationManager
from src.backend.notifications.schemas.notification import NotificationCategory, NotificationObjectType
from src.backend.notifications.messages import NotificationKind

MENTION_PATTERN = re.compile(r"@(\w+)")

class PostManager:
    """Handles business logic for posts within a thread: creation, editing, deletion, spoiler-safe retrieval, and mention notifications."""

    def __init__(
            self,
            session: AsyncSession
    ):
        """Initializes the manager and its dependent repositories and managers.

        Args:
            session: Async SQLAlchemy session.
        """
        self.session = session
        self.post_repo = PostRepository(session)
        self.club_manager = ClubManager(session, StorageService())
        self.thread_manager = ThreadManager(session)
        self.milestone_progress_manager = MilestoneProgressManager(session)
        self.milestone_manager = MilestoneManager(session)
        self.user_manager = UserManager(session)
        self.notification_manager = NotificationManager(session)
        self.membership_repo = ClubMembershipRepository(session)
        self.blocked_users_repo = BlockedUsersRepository(session)
        self.progress_repo = MilestoneProgressRepository(session)

    async def _notify_mentions(
            self,
            user: User,
            club: Club,
            post: Post,
    ) -> None:
        usernames = set(MENTION_PATTERN.findall(post.body))
        for username in usernames:
            mentioned = await self.user_manager.get_user_by_username(username)
            if not mentioned or mentioned.id == user.id:
                continue
            if not await self.membership_repo.get_user_club_membership(club, mentioned):
                continue
            if await self.blocked_users_repo.is_blocked_user(blocker_id=mentioned.id, blocked_id=user.id):
                continue
            await self.notification_manager.notify(
                mentioned,
                category=NotificationCategory.mention,
                kind=NotificationKind.mentioned,
                params={"user": user.username, "club": club.name, "post": post.title},
                actor_id=user.id,
                object_type=NotificationObjectType.post,
                object_id=post.id,
                club_id=club.id,
            )

    async def _notify_reply(
            self,
            user: User,
            club: Club,
            parent: Post,
            post: Post,
    ) -> None:
        """Tells a post's author that someone replied. The reply text is not copied into the
        notification; the list adds a quote only for readers who reached the post's stage.

        Args:
            user: Author of the reply.
            club: Club the thread belongs to.
            parent: Post being replied to.
            post: The new reply.
        """
        author = await self.user_manager.get_user_by_id(parent.author_id)
        if author:
            await self.notification_manager.notify(
                author,
                category=NotificationCategory.reply,
                kind=NotificationKind.replied,
                params={"user": user.username, "club": club.name},
                actor_id=user.id,
                object_type=NotificationObjectType.post,
                object_id=post.id,
                club_id=club.id,
            )

    async def create_post(
            self,
            user: User,
            club: Club,
            thread: Thread,
            request: CreatePost
    ) -> Post:
        """Creates a new post in a thread and notifies any mentioned users.

        Args:
            user: User creating the post.
            club: Club the thread belongs to.
            thread: Thread to post in.
            request: CreatePost payload with title, body, spoiler flag, and optional parent post ID.

        Returns:
            Newly created Post instance.

        Raises:
            NotClubMemberError: When the user is not a member of a public club.
            ClubAccessDeniedError: When the user is not a member of a private or
                secret club (indistinguishable from the club not existing).
            LockedThreadError: When the thread is locked.
            PostNotFoundError: When request.parent_post_id is set but no matching post exists.
        """
        await is_club_member(club, user, self.session)

        if thread.is_locked:
            raise LockedThreadError("Thread is locked")

        parent = None
        if request.parent_post_id:
            parent = await self.post_repo.get_post_by_id(request.parent_post_id)
            if not parent:
                raise PostNotFoundError("Post not found")
            if parent.thread_id != thread.id:
                raise PostNotInThreadError("Replied-to post is not in this thread")

        response = await self.post_repo.create_post(
            thread_id=thread.id,
            author_id=user.id,
            title=request.title,
            body=request.body,
            is_spoiler=request.is_spoiler,
            parent_post_id=request.parent_post_id,
        )
        await self.session.commit()

        if not request.is_spoiler:
            await self._notify_mentions(user, club, response)
        if parent and parent.author_id and parent.author_id != user.id:
            await self._notify_reply(user, club, parent, response)
        return await self.post_repo.get_post_by_id(response.id)


    async def update_post(
            self,
            user: User,
            thread: Thread,
            post: Post,
            request: UpdatePost
    ) -> None:
        """Updates a post's title, body, and/or spoiler flag.

        Args:
            user: User requesting the update; must be the post's author.
            thread: Thread the post belongs to.
            post: Post instance to update.
            request: UpdatePost payload with the fields to change.

        Raises:
            IsNotPostOwnerError: When the user is not the post's author.
            LockedThreadError: When the thread is locked.
        """
        await is_post_owner(post, user)

        if thread.is_locked:
            raise LockedThreadError("Thread is locked")

        await self.post_repo.update_post(
            post=post,
            title=request.title,
            body=request.body,
            is_spoiler=request.is_spoiler,
        )
        await self.session.commit()

    async def delete_post(
            self,
            user: User,
            club: Club,
            thread: Thread,
            post: Post,
    ) -> None:
        """Deletes a post, allowing either the post's author or a club owner/moderator to do so.

        Args:
            user: User requesting the deletion.
            club: Club the thread belongs to.
            thread: Thread the post belongs to.
            post: Post instance to delete.

        Raises:
            IsNotPostOwnerError: When the user authored the post but fails ownership verification.
            IsNotClubOwnerError: When the user did not author the post and is not a club owner or moderator.
            LockedThreadError: When the thread is locked.
        """
        moderating = get_user_role_in_club(club, user.id) in (MemberRole.club_owner, MemberRole.club_moderator)
        if post.author_id == user.id:
            await is_post_owner(post, user)
        else:
            is_owner_or_moderator(club, user.id)

        # A lock freezes the thread for members; the owner and moderators may still remove posts.
        if thread.is_locked and not moderating:
            raise LockedThreadError("Thread is locked")

        await self.post_repo.delete_post(
            post=post,
        )
        await self.session.commit()

    async def admin_delete_post(
            self,
            user: User,
            post: Post,
    ) -> None:
        """Deletes a post on behalf of platform staff (admin or platform moderator), bypassing ownership and lock checks.

        Args:
            user: User requesting the deletion; must be an admin or platform moderator.
            post: Post instance to delete.

        Raises:
            PermissionDeniedError: When the user is not an admin or platform moderator.
        """
        await is_staff(user)
        await self.post_repo.delete_post(
            post=post,
        )
        await self.session.commit()

    async def get_all_posts(
            self,
            club: Club,
            user: User,
            thread: Thread,
    ) -> list[Post]:
        """Lists all posts in a thread without spoiler filtering.

        Args:
            club: Club the thread belongs to.
            user: User requesting the posts; must be a club member or platform staff.
            thread: Thread to list posts from.

        Returns:
            List of Post instances in the thread.

        Raises:
            NotClubMemberError: When a non-staff user is not a member of a public club.
            ClubAccessDeniedError: When a non-staff user is not a member of a private or
                secret club (indistinguishable from the club not existing).
        """
        await can_view_club(club, user, self.session, viewed=f"posts in thread {thread.id}")

        posts = await self.post_repo.get_posts(
            thread_id=thread.id,
        )
        return posts

    async def get_posts(
            self,
            club: Club,
            thread: Thread,
            reading_session: ReadingSession,
            milestone: Milestone,
            user: User,
    ) -> list:
        """Lists posts in a session thread, hiding spoiler content the user has not reached yet.

        Args:
            club: Club the thread belongs to.
            thread: Thread to list posts from.
            reading_session: Reading session the thread's milestone belongs to.
            milestone: Milestone the thread is scoped to.
            user: User requesting the posts; must be a club member or platform staff.

        Returns:
            List of GetPostPartial instances (bodies withheld) if the user has not reached
            the thread's milestone, otherwise a list of GetPost instances with full bodies.

        Raises:
            NotClubMemberError: When a non-staff user is not a member of a public club.
            ClubAccessDeniedError: When a non-staff user is not a member of a private or
                secret club (indistinguishable from the club not existing).
        """
        await can_view_club(club, user, self.session, viewed=f"posts in milestone thread {thread.id}")

        posts = await self.post_repo.get_posts(
            thread_id=thread.id,
        )

        # No progress row yet is normal (the member has not started): everything stays gated.
        progress = await self.progress_repo.get_user_milestone_progress(reading_session.id, user.id)

        if bypasses_spoiler_gate(club, user):
            # Staff moderating a club they are not part of see full post bodies.
            spoiler_safe = False

        elif not progress:
            spoiler_safe = True

        elif progress.is_finished:
            spoiler_safe = False

        else:
            reached_milestone = await self.milestone_manager.get_milestone_by_id(milestone_id=progress.milestone_id)
            spoiler_safe = milestone.order_index > reached_milestone.order_index

        if thread.is_final and not bypasses_spoiler_gate(club, user) and not (progress and progress.is_finished):
            # "Yakuniy" thread: only members who finished the book read the bodies.
            spoiler_safe = True

        if spoiler_safe:
            return [
                GetPostPartial(
                    id=post.id,
                    thread_id=post.thread_id,
                    parent_post_id=post.parent_post_id,
                    author_id=post.author_id,
                    author_username=post.author_username,
                    title=post.title,
                    is_spoiler=post.is_spoiler,
                    edited_at=post.edited_at,
                    deleted_at=post.deleted_at,
                    created_at=post.created_at,
                )
                for post in posts
            ]

        return [
            GetPost(
                id=post.id,
                thread_id=post.thread_id,
                parent_post_id=post.parent_post_id,
                author_id=post.author_id,
                author_username=post.author_username,
                title=post.title,
                body=post.body,
                is_spoiler=post.is_spoiler,
                edited_at=post.edited_at,
                deleted_at=post.deleted_at,
                created_at=post.created_at,
            )
            for post in posts
        ]


    async def reveal_post(
            self,
            club: Club,
            user: User,
            thread: Thread,
            post: Post,
    ) -> Post:
        """Returns a single post with its body (FR-CLB-13 explicit reveal; does not move progress).

        A "Yakuniy" (final) thread stays closed to members who have not finished the book.

        Args:
            club: Club the post belongs to.
            user: User revealing the post.
            thread: Thread the post belongs to.
            post: Post to reveal.

        Returns:
            The Post.

        Raises:
            NotClubMemberError / ClubAccessDeniedError: When the user may not view the club.
            MilestoneNotReachedError: When the post is in a final thread the user has not unlocked.
        """
        await can_view_club(club, user, self.session, viewed=f"post {post.id}")
        if thread.is_final and not bypasses_spoiler_gate(club, user):
            progress = await self.progress_repo.get_user_milestone_progress(thread.session_id, user.id)
            if not (progress and progress.is_finished):
                raise MilestoneNotReachedError("Finish the book to read the final discussion")
        return post

    async def get_post_by_id(
            self,
            post_id: int,
    ) -> Post:
        """Fetches a post by ID.

        Args:
            post_id: ID of the post to fetch.

        Returns:
            Matching Post instance.

        Raises:
            PostNotFoundError: When no post with the given ID exists.
        """
        post = await self.post_repo.get_post_by_id(
            post_id=post_id,
        )
        if not post:
            raise PostNotFoundError("Post not found")
        return post
