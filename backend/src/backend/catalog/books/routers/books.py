from fastapi import APIRouter, Depends, Query, status
from fastapi_utils.cbv import cbv
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.catalog.books.managers.work import WorkManager
from src.backend.catalog.books.schemas import MAX_PAGE_SIZE, PageRequest, PageResult
from src.backend.catalog.books.schemas.work import BookSort, GetWork
from src.backend.catalog.books.services.external_catalog import DEFAULT_LANGUAGE, fetch_from_open_library, cache_work
from src.backend.core.dependencies import get_db
from src.backend.core.responses import error_responses

router = APIRouter(
    prefix="/books",
    tags=["books"]
)


@cbv(router)
class BooksRouter:
    """CBV router exposing the public book catalog under /books."""

    session: AsyncSession = Depends(get_db)

    @router.get(
        "/",
        summary="getting books or searching them (paginated)",
        response_model=PageResult[GetWork],
        status_code=status.HTTP_200_OK,
        responses=error_responses(503),
    )
    async def get_books(
            self,
            q: str | None = Query(default=None, description="Title, author, ISBN or series"),
            language: str = Query(default=DEFAULT_LANGUAGE),
            genre: str | None = Query(default=None, description="Genre slug"),
            sort: BookSort = Query(default=BookSort.popular),
            page: int = Query(default=1, ge=1),
            size: int = Query(default=50, ge=1, le=MAX_PAGE_SIZE),
    ):
        """Returns one page of catalog books, searching Open Library when the catalog has no match."""
        manager = WorkManager(self.session)
        page_request = PageRequest(page=page, size=size)
        result = await manager.get_works_page(page_request, q=q, genre=genre, sort=sort)
        if result.total_items or not (q and q.strip()) or genre:
            return result
        for item in await fetch_from_open_library(q.strip(), language):
            await cache_work(item, self.session, language)
        return await manager.get_works_page(page_request, q=q, genre=genre, sort=sort)
