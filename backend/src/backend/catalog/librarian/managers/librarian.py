from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.identity.auth.models.auth import User
from src.backend.catalog.books.managers.work import WorkManager
from src.backend.catalog.books.models.book import Work
from src.backend.catalog.books.repository.author import AuthorRepository
from src.backend.catalog.books.repository.edition import EditionRepository
from src.backend.catalog.books.repository.work import WorkRepository
from src.backend.identity.users.repository.user import UserRepository
from src.backend.notifications.managers.notification import NotificationManager
from src.backend.notifications.schemas.notification import NotificationCategory, NotificationObjectType
from src.backend.catalog.librarian.exceptions.librarian import LibrarianSubmissionNotFoundError, LibrarySubmissionStatusError
from src.backend.catalog.librarian.filters.librarian import LibrarianSubmissionFilter
from src.backend.catalog.librarian.models.librarian import LibrarianSubmission
from src.backend.catalog.librarian.repository.librarian import LibrarianSubmissionRepository
from src.backend.catalog.librarian.schemas.librarian import CreateLibrarianSubmission, LibrarianSubmissionStatus, \
    SetLibrarianSubmissionWork, ApproveLibrarianSubmission
from src.backend.notifications.messages import NotificationKind


class LibrarianSubmissionManager:
    """Handles business logic for librarian submission review workflow: creation, approval, rejection, and linking to a catalog work."""

    def __init__(
            self,
            session: AsyncSession
    ):
        """
        Args:
            session: Async SQLAlchemy session.
        """
        self.session = session
        self.submission_repo = LibrarianSubmissionRepository(session)
        self.work_manager = WorkManager(session)
        self.work_repo = WorkRepository(session)
        self.edition_repo = EditionRepository(session)
        self.author_repo = AuthorRepository(session)
        self.user_repo = UserRepository(session)
        self.notification_manager = NotificationManager(session)

    async def create(
            self,
            user: User,
            request: CreateLibrarianSubmission,
            commit: bool = True,
    ) -> LibrarianSubmission:
        """Creates a new pending librarian submission on behalf of a user.

        Nothing is added to the catalog or to the user's shelves yet: a librarian decides first,
        and the submitter is notified (with a link to the book) once it is approved.

        Args:
            user: User submitting the book proposal.
            request: CreateLibrarianSubmission payload with book details.
            commit: False when the caller commits it together with its own changes (Goodreads import).

        Returns:
            Newly created LibrarianSubmission instance.
        """
        result = await self.submission_repo.create(
            submitted_by_id=user.id,
            title=request.title,
            language=request.language,
            author_name=request.author_name,
            isbn=request.isbn,
            cover_url=request.cover_url,
        )
        if commit:
            await self.session.commit()
        return await self.submission_repo.get_submission_by_id(result.id)

    async def approve(
            self,
            user: User,
            submission: LibrarianSubmission,
            request: ApproveLibrarianSubmission | None = None,
    ) -> None:
        """Approves a pending submission and tells the submitter, with a link to the book.

        With resulting_work_id the submission is linked to that catalog book (an existing one, or
        one the librarian just created and edited); without it a book is created from the
        submission itself: title, language, author, and an edition carrying the ISBN and cover.

        Args:
            user: Librarian approving the submission.
            submission: LibrarianSubmission instance to approve.
            request: Optional ApproveLibrarianSubmission with the catalog work to link to.

        Raises:
            LibrarySubmissionStatusError: When the submission is not pending.
            WorkNotFoundError: When resulting_work_id does not match a work.
        """
        await self.submission_repo.lock(submission)
        if submission.status != LibrarianSubmissionStatus.pending:
            raise LibrarySubmissionStatusError("Only submissions with pending status can be changed")

        if request and request.resulting_work_id:
            work = await self.work_manager.get_work_by_id(request.resulting_work_id)
        else:
            work = await self._create_work_from(submission)

        await self.submission_repo.update_status(
            submission=submission,
            status=LibrarianSubmissionStatus.approved,
            reviewed_by_id=user.id
        )
        await self.submission_repo.update_resulting_work(submission=submission, work_id=work.id)
        work_id, work_title = work.id, work.canonical_title
        await self.session.commit()
        await self._notify_submitter(
            submission,
            kind=NotificationKind.submission_approved,
            params={"book": work_title},
            object_type=NotificationObjectType.work,
            object_id=work_id,
        )

    async def reject(
            self,
            user: User,
            submission: LibrarianSubmission
    ) -> None:
        """Rejects a pending submission and tells the submitter.

        Args:
            user: Librarian rejecting the submission.
            submission: LibrarianSubmission instance to reject.

        Raises:
            LibrarySubmissionStatusError: When the submission is not pending.
        """
        await self.submission_repo.lock(submission)
        if submission.status != LibrarianSubmissionStatus.pending:
            raise LibrarySubmissionStatusError("Only submissions with pending status can be changed")

        await self.submission_repo.update_status(
            submission=submission,
            status=LibrarianSubmissionStatus.rejected,
            reviewed_by_id=user.id
        )
        await self.session.commit()
        await self._notify_submitter(submission, kind=NotificationKind.submission_rejected, params={"book": submission.title})

    async def set_work_id(
            self,
            submission: LibrarianSubmission,
            request: SetLibrarianSubmissionWork
    ) -> None:
        """Re-links an approved submission to another catalog work (e.g. after a duplicate was found).

        Args:
            submission: LibrarianSubmission instance to update.
            request: SetLibrarianSubmissionWork payload with the resulting work ID.

        Raises:
            LibrarySubmissionStatusError: When the submission is not approved.
            WorkNotFoundError: When no work with the given ID exists.
        """
        if submission.status != LibrarianSubmissionStatus.approved:
            raise LibrarySubmissionStatusError("Only approved submissions can have work id")

        work = await self.work_manager.get_work_by_id(request.resulting_work_id)
        await self.submission_repo.update_resulting_work(
            submission=submission,
            work_id=work.id,
        )
        await self.session.commit()

    async def _create_work_from(
            self,
            submission: LibrarianSubmission,
    ) -> Work:
        """Creates a catalog work from a submission: title, language, author, and (with an ISBN or
        cover) a primary edition holding them.

        Args:
            submission: Submission being approved.

        Returns:
            The new Work.
        """
        work = await self.work_repo.create_work(
            canonical_title=submission.title,
            primary_language=submission.language,
        )
        name = submission.author_name.strip()
        if name:
            author = await self.author_repo.get_author_by_name(name) or await self.author_repo.create_author(name=name)
            await self.author_repo.add_author_to_work(work.id, author.id)
        if submission.isbn or submission.cover_url:
            # External ids are unique and required; a submission has none, so it gets its own.
            await self.edition_repo.create_edition(
                work_id=work.id,
                title=submission.title,
                language=submission.language,
                google_books_id=f"submission:{submission.id}",
                open_library_id=f"submission:{submission.id}",
                isbn=submission.isbn,
                cover_url=submission.cover_url,
                is_primary=True,
            )
        return work

    async def _notify_submitter(
            self,
            submission: LibrarianSubmission,
            kind: NotificationKind,
            params: dict,
            object_type: str | None = None,
            object_id: int | None = None,
    ) -> None:
        """Tells the submitter how the librarian decided.

        Args:
            submission: Reviewed submission.
            kind: Message kind.
            params: Message parameters.
            object_type: Optional referenced object type (the added book).
            object_id: Optional referenced object ID.
        """
        if not submission.submitted_by_id:
            return
        submitter = await self.user_repo.get_user_by_id(submission.submitted_by_id)
        if submitter:
            await self.notification_manager.notify(
                submitter,
                category=NotificationCategory.general,
                kind=kind,
                params=params,
                object_type=object_type,
                object_id=object_id,
            )

    async def get_submissions(
            self,
            filters: LibrarianSubmissionFilter
    ) -> list[LibrarianSubmission]:
        """Lists librarian submissions matching the given filters.

        Args:
            filters: LibrarianSubmissionFilter with search, status, and ordering criteria.

        Returns:
            List of matching LibrarianSubmission instances.
        """
        result = await self.submission_repo.get_submissions(
            filters=filters
        )
        return result

    async def get_submission_by_id(
            self,
            submission_id: int
    ) -> LibrarianSubmission:
        """Fetches a submission by ID, raising an error if not found.

        Args:
            submission_id: ID of the submission to retrieve.

        Returns:
            LibrarianSubmission instance.

        Raises:
            LibrarianSubmissionNotFoundError: When no submission with the given ID exists.
        """
        result = await self.submission_repo.get_submission_by_id(
            submission_id=submission_id
        )
        if not result:
            raise LibrarianSubmissionNotFoundError("Librarian submission not found")
        return result
