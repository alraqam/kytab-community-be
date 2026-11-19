from fastapi import APIRouter, Depends, status
from fastapi_filter import FilterDepends
from fastapi_utils.cbv import cbv

from src.backend.identity.auth.models.auth import User
from src.backend.catalog.librarian.dependencies.librarian import get_librarian_submission_manager, is_librarian, \
    get_librarian_submission_or_404, is_librarian_or_admin
from src.backend.catalog.librarian.filters.librarian import LibrarianSubmissionFilter
from src.backend.catalog.librarian.managers.librarian import LibrarianSubmissionManager
from src.backend.catalog.librarian.models.librarian import LibrarianSubmission
from src.backend.catalog.librarian.schemas.librarian import SetLibrarianSubmissionWork, GetLibrarianSubmission, \
    ApproveLibrarianSubmission
from src.backend.core.responses import error_responses

router = APIRouter(
    prefix="/librarian/submission",
    tags=["librarian_submission"]
)

@cbv(router)
class LibrarianSubmissionRouter:
    """CBV router for librarian review of book submissions: approve, reject, link to a work, and list."""

    manager: LibrarianSubmissionManager = Depends(get_librarian_submission_manager)

    @router.put(
        "/{submission_id}/approve",
        summary="approving submission",
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 403, 404, 409),
    )
    async def approve(
            self,
            request: ApproveLibrarianSubmission | None = None,
            user: User = Depends(is_librarian),
            submission: LibrarianSubmission = Depends(get_librarian_submission_or_404)
    ):
        """Approves a pending submission: links it to resulting_work_id, or creates the book from it."""
        await self.manager.approve(user, submission, request)

    @router.put(
        "/{submission_id}/reject",
        summary="rejecting submission",
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 403, 404, 409),
    )
    async def reject(
            self,
            user: User = Depends(is_librarian),
            submission: LibrarianSubmission = Depends(get_librarian_submission_or_404)
    ):
        """Rejects a pending submission."""
        await self.manager.reject(user, submission)

    @router.put(
        "/{submission_id}/set-work",
        summary="linking an approved submission to an existing work",
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 403, 404, 409),
    )
    async def set_work_id(
            self,
            request: SetLibrarianSubmissionWork,
            submission: LibrarianSubmission = Depends(get_librarian_submission_or_404),
            user: User = Depends(is_librarian),
    ):
        """Links an approved submission to its resulting catalog work."""
        await self.manager.set_work_id(submission, request)

    @router.get(
        "/",
        summary="getting all submissions",
        response_model=list[GetLibrarianSubmission],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 403),
    )
    async def get_submissions(
            self,
            user: User = Depends(is_librarian_or_admin),
            filters: LibrarianSubmissionFilter = FilterDepends(LibrarianSubmissionFilter)
    ):
        """Lists submissions, optionally filtered and sorted."""
        result = await self.manager.get_submissions(filters)
        return result

    @router.get(
        "/{submission_id}",
        summary="getting submissions by id",
        response_model=GetLibrarianSubmission,
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 403, 404),
    )
    async def get_submission_by_id(
            self,
            user: User = Depends(is_librarian_or_admin),
            submission: LibrarianSubmission = Depends(get_librarian_submission_or_404)
    ):
        """Returns the submission with the given ID."""
        return submission
