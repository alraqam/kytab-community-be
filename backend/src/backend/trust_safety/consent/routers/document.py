from fastapi import APIRouter, Depends, status
from fastapi_filter import FilterDepends
from fastapi_utils.cbv import cbv

from src.backend.identity.auth.dependencies.auth import get_current_user, get_current_user_or_none
from src.backend.identity.auth.models.auth import User
from src.backend.trust_safety.consent.dependencies.consent import get_legal_document_manager, get_legal_document_or_404
from src.backend.trust_safety.consent.filters.consent import LegalDocumentFilter
from src.backend.trust_safety.consent.managers.document import LegalDocumentManager
from src.backend.trust_safety.consent.models.consent import LegalDocument
from src.backend.trust_safety.consent.exceptions.consent import DocumentNotFoundError
from src.backend.trust_safety.consent.schemas.consent import GetLegalDocument, CreateLegalDocument
from src.backend.core.responses import error_responses

router = APIRouter(
    prefix="/document",
    tags=["documents"]
)

@cbv(router)
class DocumentRouter:
    """CBV router for managing legal documents: publishing versions and toggling the current one.

    Reading documents needs no login, so guests can read the Terms and Privacy Policy before
    registering; guests see only the current versions.
    """

    manager: LegalDocumentManager = Depends(get_legal_document_manager)

    @router.post(
        "/",
        summary="creating documents",
        response_model=GetLegalDocument,
        status_code=status.HTTP_201_CREATED,
        responses=error_responses(401, 403),
    )
    async def create_compliant(
            self,
            request: CreateLegalDocument,
            user: User = Depends(get_current_user)
    ):
        """Publishes a new legal document version."""
        result = await self.manager.create_legal_document(user, request)
        return result

    @router.put(
        "/{document_id}/current",
        summary="making document current",
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 403, 404),
    )
    async def make_current(
            self,
            document: LegalDocument = Depends(get_legal_document_or_404),
            user: User = Depends(get_current_user)
    ):
        """Marks a document as the current version."""
        await self.manager.make_current(user, document)

    @router.put(
        "/{document_id}/remove-current",
        summary="removing document current",
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 403, 404),
    )
    async def remove_current(
            self,
            document: LegalDocument = Depends(get_legal_document_or_404),
            user: User = Depends(get_current_user)
    ):
        """Unmarks a document as the current version."""
        await self.manager.remove_current(user, document)


    @router.get(
        "/{document_id}",
        summary="getting document by id",
        response_model=GetLegalDocument,
        status_code=status.HTTP_200_OK,
        responses=error_responses(404),
    )
    async def get_document_by_id(
            self,
            document: LegalDocument = Depends(get_legal_document_or_404),
            user: User | None = Depends(get_current_user_or_none)
    ):
        """Fetches a single legal document by ID; guests can fetch only current versions."""
        if user is None and not document.is_current:
            raise DocumentNotFoundError("Document not found")
        return document

    @router.get(
        "/",
        summary="getting documents",
        response_model=list[GetLegalDocument],
        status_code=status.HTTP_200_OK,
    )
    async def get_documents(
            self,
            filters: LegalDocumentFilter = FilterDepends(LegalDocumentFilter),
            user: User | None = Depends(get_current_user_or_none)
    ):
        """Lists legal documents, optionally filtered; guests see only current versions."""
        if user is None:
            filters.is_current = True
        result = await self.manager.get_documents(filters)
        return result