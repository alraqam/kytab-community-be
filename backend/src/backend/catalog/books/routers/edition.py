from fastapi import APIRouter, Depends, Query, status
from fastapi_filter import FilterDepends
from fastapi_utils.cbv import cbv

from src.backend.catalog.books.dependencies.edition import get_edition_manager, get_edition_or_404
from src.backend.catalog.books.filters.book import EditionFilter
from src.backend.catalog.books.managers.edition import EditionManager
from src.backend.catalog.books.models.book import Edition
from src.backend.catalog.books.schemas import MAX_PAGE_SIZE, PageRequest, PageResult
from src.backend.catalog.books.schemas.edition import GetEdition
from src.backend.core.responses import error_responses

router = APIRouter(
    prefix="/editions",
    tags=["editions"]
)


@cbv(router)
class EditionRouter:
    """CBV router exposing Edition read endpoints under /editions."""

    manager: EditionManager = Depends(get_edition_manager)

    @router.get(
        "/",
        summary="getting all editions",
        response_model=PageResult[GetEdition],
        status_code=status.HTTP_200_OK,
    )
    async def get_editions(
            self,
            filters: EditionFilter = FilterDepends(EditionFilter),
            page: int = Query(default=1, ge=1),
            size: int = Query(default=50, ge=1, le=MAX_PAGE_SIZE),
    ):
        """Returns one page of editions with optional filtering and sort."""
        return await self.manager.get_editions_page(filters, PageRequest(page=page, size=size))

    @router.get(
        "/{edition_id}",
        summary="getting edition by id",
        response_model=GetEdition,
        status_code=status.HTTP_200_OK,
        responses=error_responses(404),
    )
    async def get_edition_by_id(
            self,
            edition: Edition = Depends(get_edition_or_404),
    ):
        """Returns the edition with the given ID."""
        return edition
