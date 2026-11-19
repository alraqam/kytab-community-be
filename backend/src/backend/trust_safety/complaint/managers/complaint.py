from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.catalog.books.schemas import PageRequest, PageResult

from src.backend.clubs.club_membership.permissions.membership import can_preview_club, can_view_club
from src.backend.clubs.club_membership.permissions.membership import is_owner_or_moderator, ensure_staff_club_access, \
    has_staff_club_access
from src.backend.clubs.clubs.repository.club import ClubRepository
from src.backend.clubs.clubs.managers.club import ClubManager
from src.backend.core.storage import StorageService
from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.thread.managers.posts import PostManager
from src.backend.clubs.thread.repository.posts import PostRepository
from src.backend.clubs.thread.repository.thread import ThreadRepository
from src.backend.identity.auth.models.auth import User
from src.backend.identity.users.dependencies.user import ensure_can_moderate_user
from src.backend.identity.users.managers.user import UserManager
from src.backend.identity.users.schemas.user import UpdateUserActivity
from src.backend.library.reviews.managers.comments import ReviewCommentManager
from src.backend.library.reviews.managers.review import ReviewManager
from src.backend.library.reviews.repositories.comments import ReviewCommentRepository
from src.backend.library.reviews.repositories.review import ReviewRepository
from src.backend.identity.users.repository.user import UserRepository
from src.backend.trust_safety.complaint.exceptions.complaint import ComplaintStatusError, ComplaintNotFoundError, \
    InvalidComplaintActionError
from src.backend.trust_safety.complaint.filters.complaint import ComplaintFilter
from src.backend.trust_safety.complaint.models.complaint import Complaint
from src.backend.trust_safety.complaint.repository.complaint import ComplaintRepository
from src.backend.trust_safety.complaint.schemas.complaint import CreateComplaint, ComplaintObjectType, ComplaintStatus, \
    WarnComplaintTarget, GetComplaintTarget, GetComplaint
from src.backend.notifications.managers.notification import NotificationManager
from src.backend.notifications.schemas.notification import NotificationCategory, NotificationObjectType
from src.backend.notifications.messages import NotificationKind

TARGET_EXCERPT_LENGTH = 300


class ComplaintManager:
    """Handles complaint business logic: filing, moderation review, and enforcement actions against reported content/users."""

    def __init__(
            self,
            session: AsyncSession
    ):
        self.session = session
        self.complaint_repo = ComplaintRepository(session)
        self.review_manager = ReviewManager(session)
        self.club_manager = ClubManager(session, StorageService())
        self.comment_manager = ReviewCommentManager(session)
        self.post_manager = PostManager(session)
        self.user_manager = UserManager(session)
        self.notification_manager = NotificationManager(session)
        self.club_repo = ClubRepository(session)
        self.post_repo = PostRepository(session)
        self.thread_repo = ThreadRepository(session)
        self.review_repo = ReviewRepository(session)
        self.comment_repo = ReviewCommentRepository(session)
        self.user_repo = UserRepository(session)

    async def _get_complaint_club(
            self,
            complaint: Complaint,
    ) -> Club | None:
        """Returns the club a complaint concerns (the reported club, or the club a reported post is in).

        Args:
            complaint: Complaint to inspect.

        Returns:
            Club instance, or None when the complaint isn't about club content or the object no longer exists.
        """
        match complaint.object_type:
            case ComplaintObjectType.club:
                return await self.club_repo.get_club_by_id(complaint.object_id)
            case ComplaintObjectType.post:
                post = await self.post_repo.get_post_by_id(complaint.object_id)
                if not post:
                    return None
                thread = await self.thread_repo.get_thread_by_id(post.thread_id)
                if not thread:
                    return None
                return await self.club_repo.get_club_by_id(thread.club_id)
        return None

    async def _ensure_can_handle(
            self,
            user: User,
            complaint: Complaint,
    ) -> None:
        """Verifies a staff member may act on a complaint.

        Complaints about a club or a post inside a club may only be handled by an admin or
        by the platform moderator assigned to that club. Other complaints (reviews, review
        comments, users) can be handled by any platform staff member.

        Args:
            user: Staff member handling the complaint.
            complaint: Complaint being handled.

        Raises:
            PermissionDeniedError: When a platform moderator handles a complaint about a club not assigned to them.
        """
        club = await self._get_complaint_club(complaint)
        if club is not None:
            ensure_staff_club_access(club, user)


    async def create_compliant(
            self,
            user: User,
            request: CreateComplaint,
    ) -> Complaint:
        """Files a new complaint after verifying the reported object exists.

        Args:
            user: User filing the complaint.
            request: CreateComplaint payload with the target object and category.

        Returns:
            Newly created Complaint instance.
        """
        match request.object_type:
            case ComplaintObjectType.review:
                await self.review_manager.get_review_by_id(request.object_id)
            case ComplaintObjectType.comment:
                await self.comment_manager.get_comment_by_id(request.object_id)
            case ComplaintObjectType.post:
                post = await self.post_manager.get_post_by_id(request.object_id)
                thread = await self.thread_repo.get_thread_by_id(post.thread_id)
                club = await self.club_manager.get_club_by_id(thread.club_id)
                await can_view_club(club, user, self.session, viewed=f"post {post.id} to report it")
            case ComplaintObjectType.club:
                club = await self.club_manager.get_club_by_id(request.object_id)
                await can_preview_club(club, user, self.session)
            case ComplaintObjectType.user:
                await self.user_manager.get_user_by_id(request.object_id)

        result = await self.complaint_repo.create_complaint(
            reporter_id=user.id,
            object_type=request.object_type,
            object_id=request.object_id,
            category=request.category,
            comment=request.comment,
        )
        await self.session.commit()
        return await self.complaint_repo.get_complaint_by_id(result.id)

    async def _claim(
            self,
            user: User,
            complaint: Complaint,
            status: str,
    ) -> None:
        """Stamps the decision on a locked pending complaint, without committing.

        Called right after the checks, before the action itself: whatever the action commits
        (a suspension, a deleted post, a warning) commits this status with it, so a moderator
        acting on the same complaint at the same time sees it is no longer pending. If the
        action fails before committing, the claim is rolled back with it.

        Args:
            user: Moderator deciding the complaint.
            complaint: Complaint instance, already locked.
            status: Terminal status to apply (reviewed or dismissed).
        """
        await self.complaint_repo.resolve_complaint(
            user_id=user.id,
            complaint=complaint
        )
        await self.complaint_repo.update_complaint_status(complaint, status)

    async def _notify_reporter(
            self,
            complaint: Complaint,
            kind: NotificationKind,
    ) -> None:
        """Commits the decision and tells the reporter how their report was handled.

        Args:
            complaint: Decided complaint.
            kind: Message kind sent to the reporter (reviewed or dismissed).
        """
        await self.session.commit()
        reporter = await self.user_manager.get_user_by_id(complaint.reporter_id)
        await self.notification_manager.notify(
            reporter,
            category=NotificationCategory.general,
            kind=kind,
            object_type=NotificationObjectType.complaint,
            object_id=complaint.id,
        )

    async def resolve_complaint(
            self,
            user: User,
            complaint: Complaint
    ) -> None:
        """Marks a pending complaint as reviewed and notifies the reporter.

        Args:
            user: Moderator resolving the complaint.
            complaint: Complaint instance to resolve.

        Raises:
            ComplaintStatusError: When the complaint is not pending.
            PermissionDeniedError: When a platform moderator handles a complaint about a club not assigned to them.
        """
        await self.complaint_repo.lock(complaint)
        if complaint.status != ComplaintStatus.pending:
            raise ComplaintStatusError("Complaint status error")
        await self._ensure_can_handle(user, complaint)
        await self._claim(user, complaint, ComplaintStatus.reviewed)
        await self._notify_reporter(complaint, NotificationKind.report_reviewed)

    async def dismiss_complaint(
            self,
            user: User,
            complaint: Complaint
    ) -> None:
        """Marks a pending complaint as dismissed and notifies the reporter.

        Args:
            user: Moderator dismissing the complaint.
            complaint: Complaint instance to dismiss.

        Raises:
            ComplaintStatusError: When the complaint is not pending.
            PermissionDeniedError: When a platform moderator handles a complaint about a club not assigned to them.
        """
        await self.complaint_repo.lock(complaint)
        if complaint.status != ComplaintStatus.pending:
            raise ComplaintStatusError("Complaint status error")
        await self._ensure_can_handle(user, complaint)
        await self._claim(user, complaint, ComplaintStatus.dismissed)
        await self._notify_reporter(complaint, NotificationKind.report_dismissed)

    async def _get_target_user(
            self,
            complaint: Complaint,
    ) -> User:
        """Resolves the user who owns/authored the content a complaint targets, or the reported user directly.

        Args:
            complaint: Complaint to resolve the target user for.

        Returns:
            User instance the complaint's moderation actions should apply to.
        """
        match complaint.object_type:
            case ComplaintObjectType.review:
                review = await self.review_manager.get_review_by_id(complaint.object_id)
                return await self.user_manager.get_user_by_id(review.user_id)
            case ComplaintObjectType.comment:
                comment = await self.comment_manager.get_comment_by_id(complaint.object_id)
                return await self.user_manager.get_user_by_id(comment.user_id)
            case ComplaintObjectType.post:
                post = await self.post_manager.get_post_by_id(complaint.object_id)
                return await self.user_manager.get_user_by_id(post.author_id)
            case ComplaintObjectType.club:
                club = await self.club_manager.get_club_by_id(complaint.object_id)
                return await self.user_manager.get_user_by_id(club.owner_id)
            case ComplaintObjectType.user:
                return await self.user_manager.get_user_by_id(complaint.object_id)

    async def remove_complaint_content(
            self,
            user: User,
            complaint: Complaint,
    ) -> None:
        """Deletes the reported content (review, comment, or post) and resolves the complaint.

        Args:
            user: Moderator performing the removal.
            complaint: Complaint whose reported content should be removed.

        Raises:
            ComplaintStatusError: When the complaint is not pending.
            PermissionDeniedError: When a platform moderator handles a complaint about a club not assigned to them.
            InvalidComplaintActionError: When the complaint's object type doesn't support content removal.
        """
        await self.complaint_repo.lock(complaint)
        if complaint.status != ComplaintStatus.pending:
            raise ComplaintStatusError("Complaint status error")
        await self._ensure_can_handle(user, complaint)
        await self._claim(user, complaint, ComplaintStatus.reviewed)

        match complaint.object_type:
            case ComplaintObjectType.review:
                review = await self.review_manager.get_review_by_id(complaint.object_id)
                await self.review_manager.admin_delete_review(user, review)
            case ComplaintObjectType.comment:
                comment = await self.comment_manager.get_comment_by_id(complaint.object_id)
                await self.comment_manager.delete_user_comment(user, comment)
            case ComplaintObjectType.post:
                post = await self.post_manager.get_post_by_id(complaint.object_id)
                await self.post_manager.admin_delete_post(user, post)
            case _:
                raise InvalidComplaintActionError("Only reviews, comments, and posts support content removal")

        await self._notify_reporter(complaint, NotificationKind.report_reviewed)

    async def warn_complaint_target(
            self,
            user: User,
            complaint: Complaint,
            request: WarnComplaintTarget,
    ) -> None:
        """Sends a moderation warning notification to a complaint's target and resolves the complaint.

        Args:
            user: Moderator issuing the warning.
            complaint: Complaint whose target should be warned.
            request: WarnComplaintTarget payload with the warning message.

        Raises:
            ComplaintStatusError: When the complaint is not pending.
            PermissionDeniedError: When a platform moderator handles a complaint about a club not assigned to them.
        """
        await self.complaint_repo.lock(complaint)
        if complaint.status != ComplaintStatus.pending:
            raise ComplaintStatusError("Complaint status error")
        await self._ensure_can_handle(user, complaint)
        await self._claim(user, complaint, ComplaintStatus.reviewed)

        target = await self._get_target_user(complaint)
        await self.notification_manager.notify(
            target,
            category=NotificationCategory.general,
            kind=NotificationKind.moderation_warning,
            params={"message": request.message},
            object_type=NotificationObjectType.complaint,
            object_id=complaint.id,
        )
        await self._notify_reporter(complaint, NotificationKind.report_reviewed)

    async def suspend_complaint_target(
            self,
            user: User,
            complaint: Complaint,
    ) -> None:
        """Deactivates a complaint's target user and resolves the complaint.

        Args:
            user: Moderator performing the suspension.
            complaint: Complaint whose target should be suspended.

        Raises:
            ComplaintStatusError: When the complaint is not pending.
            PermissionDeniedError: When a platform moderator handles a complaint about a club not assigned to them.
            PermissionDeniedError: When a platform moderator targets a staff account.
        """
        await self.complaint_repo.lock(complaint)
        if complaint.status != ComplaintStatus.pending:
            raise ComplaintStatusError("Complaint status error")
        await self._ensure_can_handle(user, complaint)

        target = await self._get_target_user(complaint)
        ensure_can_moderate_user(user, target)
        await self._claim(user, complaint, ComplaintStatus.reviewed)
        await self.user_manager.update_user_activity(target, UpdateUserActivity(is_active=False))
        await self._notify_reporter(complaint, NotificationKind.report_reviewed)

    async def ban_complaint_target(
            self,
            user: User,
            complaint: Complaint,
    ) -> None:
        """Deletes a complaint's target user account and resolves the complaint.

        Args:
            user: Moderator performing the ban.
            complaint: Complaint whose target should be banned.

        Raises:
            ComplaintStatusError: When the complaint is not pending.
            PermissionDeniedError: When a platform moderator handles a complaint about a club not assigned to them.
            PermissionDeniedError: When a platform moderator targets a staff account.
        """
        await self.complaint_repo.lock(complaint)
        if complaint.status != ComplaintStatus.pending:
            raise ComplaintStatusError("Complaint status error")
        await self._ensure_can_handle(user, complaint)

        target = await self._get_target_user(complaint)
        ensure_can_moderate_user(user, target)
        await self._claim(user, complaint, ComplaintStatus.reviewed)
        await self.user_manager.update_user_activity(target, UpdateUserActivity(is_active=False))
        await self.user_manager.delete_user(target)
        await self._notify_reporter(complaint, NotificationKind.report_reviewed)

    async def get_club_complaints(
            self,
            user: User,
            club: Club,
    ) -> list[Complaint]:
        """Lists complaints filed within a club, for club owners/moderators, admins, and the
        club's assigned platform moderator.

        Args:
            user: User requesting the complaints.
            club: Club to fetch complaints for.

        Returns:
            List of Complaint instances filed against the club or its content.

        Raises:
            IsNotClubOwnerError: When the user is neither a club manager nor staff with access to the club.
        """
        if not has_staff_club_access(club, user):
            is_owner_or_moderator(club, user.id)
        return await self.complaint_repo.get_club_complaints(club.id)

    async def escalate_complaint(
            self,
            user: User,
            club: Club,
            complaint: Complaint,
    ) -> None:
        """Escalates a club-level complaint to platform moderation.

        Args:
            user: User escalating the complaint; must own or moderate the club.
            club: Club the complaint belongs to.
            complaint: Complaint instance to escalate.

        Raises:
            IsNotClubOwnerError: When the user is neither the club owner nor a moderator.
            ComplaintNotFoundError: When the complaint does not belong to this club.
            ComplaintStatusError: When the complaint is not pending.
        """
        is_owner_or_moderator(club, user.id)

        club_complaints = await self.complaint_repo.get_club_complaints(club.id)
        if complaint.id not in [c.id for c in club_complaints]:
            raise ComplaintNotFoundError("Complaint not found in this club")

        await self.complaint_repo.lock(complaint)
        if complaint.status != ComplaintStatus.pending:
            raise ComplaintStatusError("Complaint status error")

        await self.complaint_repo.update_escalated(complaint, True)
        await self.session.commit()

    async def get_complaints(
            self,
            filters: ComplaintFilter,
            page_request: PageRequest,
            club_id: int | None = None,
    ) -> PageResult[GetComplaint]:
        """Returns one page of complaints matching the given filters.

        Args:
            filters: ComplaintFilter with search, type, category, status, escalation, and date criteria.
            page_request: Page number and size.
            club_id: Only complaints about this club or posts in its threads, or None for all.

        Returns:
            PageResult of GetComplaint payloads.
        """
        complaints, total = await self.complaint_repo.get_complaints(filters, page_request, club_id)
        return PageResult(
            items=[GetComplaint.model_validate(complaint, from_attributes=True) for complaint in complaints],
            page=page_request.page,
            size=page_request.size,
            total_items=total,
        )

    async def get_complaint_by_id(
            self,
            complaint_id: int
    ) -> Complaint:
        """Fetches a single complaint by ID.

        Args:
            complaint_id: ID of the complaint to fetch.

        Returns:
            Matching Complaint instance.

        Raises:
            ComplaintNotFoundError: When no complaint matches the ID.
        """
        result = await self.complaint_repo.get_complaint_by_id(complaint_id)
        if not result:
            raise ComplaintNotFoundError("Complaint not found")
        return result

    async def get_complaint_target(
            self,
            user: User,
            complaint: Complaint,
    ) -> GetComplaintTarget:
        """Describes what a complaint points at: an excerpt, its author, and its club or book.

        Like the complaint actions, complaints about a club or its posts are only described to
        admins and the club's assigned platform moderator.

        Args:
            user: Staff member viewing the complaint.
            complaint: Complaint to describe.

        Returns:
            GetComplaintTarget; fields stay None when the reported object no longer exists.

        Raises:
            PermissionDeniedError: When a platform moderator views a complaint about a club not assigned to them.
        """
        await self._ensure_can_handle(user, complaint)
        target = GetComplaintTarget()
        object_id = complaint.object_id
        if complaint.object_type == ComplaintObjectType.post:
            post = await self.post_repo.get_post_by_id(object_id)
            thread = await self.thread_repo.get_thread_by_id(post.thread_id) if post else None
            club = await self.club_repo.get_club_by_id(thread.club_id) if thread else None
            if post:
                target.excerpt = post.body[:TARGET_EXCERPT_LENGTH]
                target.user_id, target.username = post.author_id, post.author_username
            if thread:
                target.thread_id = thread.id
            if club:
                target.club_id, target.club_name = club.id, club.name
        elif complaint.object_type == ComplaintObjectType.review:
            review = await self.review_repo.get_review_by_id(object_id)
            if review:
                target.excerpt = (review.text or "")[:TARGET_EXCERPT_LENGTH] or None
                target.user_id, target.work_id = review.user_id, review.work_id
                target.username = await self._username(review.user_id)
        elif complaint.object_type == ComplaintObjectType.comment:
            comment = await self.comment_repo.get_comment_by_id(object_id)
            review = await self.review_repo.get_review_by_id(comment.review_id) if comment else None
            if comment:
                target.excerpt = comment.text[:TARGET_EXCERPT_LENGTH]
                target.user_id = comment.user_id
                target.username = await self._username(comment.user_id)
            if review:
                target.work_id = review.work_id
        elif complaint.object_type == ComplaintObjectType.club:
            club = await self.club_repo.get_club_by_id(object_id)
            if club:
                target.excerpt = club.description
                target.user_id, target.username = club.owner_id, club.owner_username
                target.club_id, target.club_name = club.id, club.name
        elif complaint.object_type == ComplaintObjectType.user:
            target.user_id = object_id
            target.username = await self._username(object_id)
            target.excerpt = f"@{target.username}" if target.username else None
        return target

    async def _username(
            self,
            user_id: int
    ) -> str | None:
        """Returns a user's username, or None if the user no longer exists.

        Args:
            user_id: ID of the user.

        Returns:
            Username or None.
        """
        user = await self.user_repo.get_user_by_id(user_id)
        return user.username if user else None
