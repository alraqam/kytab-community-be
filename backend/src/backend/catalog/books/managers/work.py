from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.catalog.books.exceptions.book import WorkNotFoundError, DuplicateMergeError
from src.backend.catalog.books.schemas import PageRequest, PageResult
from src.backend.catalog.books.models.book import Work
from src.backend.catalog.books.repository.work import WorkRepository
from src.backend.catalog.books.schemas.work import CreateWork, UpdateWork, GetWork, BookSort
from src.backend.notifications.messages import NotificationKind


class WorkManager:
    """Handles business logic for Work operations."""

    def __init__(
            self,
            session: AsyncSession,
    ):
        """
        Args:
            session: Async SQLAlchemy session.
        """
        self.session = session
        self.work_repo = WorkRepository(session)

    async def create_work(
            self,
            request: CreateWork,
    ) -> Work:
        """Creates a new work.

        Args:
            request: CreateWork payload with title, description, and language.

        Returns:
            Newly created Work instance.
        """
        work = await self.work_repo.create_work(
            canonical_title=request.canonical_title,
            description=request.description,
            primary_language=request.primary_language,
        )
        await self.session.commit()
        return await self.work_repo.get_work_by_id(work.id)

    async def update_work(
            self,
            work_id: int,
            request: UpdateWork,
    ) -> Work:
        """Updates an existing work.

        Args:
            work_id: ID of the work to update.
            request: UpdateWork payload with optional title, description, and language.

        Returns:
            Updated Work instance.

        Raises:
            WorkNotFoundError: When no work with the given ID exists.
        """
        work = await self.get_work_by_id(work_id)
        await self.work_repo.update_work(
            work,
            canonical_title=request.canonical_title,
            description=request.description,
            primary_language=request.primary_language,
        )
        await self.session.commit()
        return work

    async def delete_work(
            self,
            work_id: int,
    ) -> None:
        """Deletes a work.

        Args:
            work_id: ID of the work to delete.

        Raises:
            WorkNotFoundError: When no work with the given ID exists.
        """
        work = await self.get_work_by_id(work_id)
        await self.work_repo.delete_work(work)
        await self.session.commit()

    async def get_work_by_id(
            self,
            work_id: int,
    ) -> Work:
        """Fetches a work by ID, raising an error if not found.

        Args:
            work_id: ID of the work to retrieve.

        Returns:
            Work instance.

        Raises:
            WorkNotFoundError: When no work with the given ID exists.
        """
        work = await self.work_repo.get_work_by_id(work_id)
        if not work:
            raise WorkNotFoundError("Work not found")
        return work

    async def get_works_by_title(
            self,
            title: str,
    ) -> list[Work]:
        """Returns works whose canonical title matches exactly, case-insensitively.

        Args:
            title: Title to match.

        Returns:
            List of matching Work instances.
        """
        return await self.work_repo.get_works_by_title(title)

    async def get_works_page(
            self,
            page_request: PageRequest,
            q: str | None = None,
            genre: str | None = None,
            sort: BookSort = BookSort.popular,
    ) -> PageResult[GetWork]:
        """Returns one page of catalog works, searched, filtered by genre slug and sorted.

        Args:
            page_request: Page number and size.
            q: Optional search text (title, author, ISBN, series).
            genre: Optional genre slug.
            sort: Ordering of the list.

        Returns:
            PageResult of GetWork payloads.
        """
        works, total = await self.work_repo.get_works_page(page_request, q=q, genre=genre, sort=sort)
        return PageResult(
            items=[GetWork.model_validate(work) for work in works],
            page=page_request.page,
            size=page_request.size,
            total_items=total,
        )

    async def merge_works(
            self,
            source_work_id: int,
            target_work_id: int,
    ) -> Work:
        """Merges a duplicate work into the canonical target work.

        Editions, shelf items, reviews, reading sessions, and author/genre/series
        links are reassigned to the target before the duplicate is deleted.

        Args:
            source_work_id: ID of the duplicate work to merge away.
            target_work_id: ID of the canonical work to keep.

        Returns:
            The canonical target Work instance.

        Raises:
            DuplicateMergeError: When source and target are the same work.
            WorkNotFoundError: When either work does not exist.
        """
        if source_work_id == target_work_id:
            raise DuplicateMergeError("Cannot merge a work into itself")

        source = await self.get_work_by_id(source_work_id)
        target = await self.get_work_by_id(target_work_id)
        source_title = source.canonical_title

        users_with_two_reviews = await self.work_repo.merge_works(source.id, target.id)
        await self.work_repo.delete_work(source)
        await self.session.commit()
        await self._notify_review_kept(users_with_two_reviews, source_title, target)
        # Links, cover and ratings changed in bulk SQL: reload the kept work instead of the cached copy.
        target_id = target.id
        self.session.expire(target)
        return await self.get_work_by_id(target_id)

    async def _notify_review_kept(
            self,
            user_ids: list[int],
            source_title: str,
            target: Work,
    ) -> None:
        """Tells readers who had reviewed both merged works that only their later review was kept.

        Args:
            user_ids: Readers who lost their older review in the merge.
            source_title: Title of the duplicate that was merged away.
            target: Work that absorbed the duplicate.
        """
        if not user_ids:
            return
        target_id, target_title = target.id, target.canonical_title
        # Imported here: the notification layer depends on clubs, which depend on the catalog.
        from src.backend.identity.users.repository.user import UserRepository
        from src.backend.notifications.managers.notification import NotificationManager
        from src.backend.notifications.schemas.notification import NotificationCategory, NotificationObjectType

        notification_manager = NotificationManager(self.session)
        user_repo = UserRepository(self.session)
        for user_id in user_ids:
            user = await user_repo.get_user_by_id(user_id)
            if user is None:
                continue
            await notification_manager.notify(
                user,
                category=NotificationCategory.general,
                kind=NotificationKind.works_merged,
                params={"source": source_title, "target": target_title},
                object_type=NotificationObjectType.work,
                object_id=target_id,
            )
