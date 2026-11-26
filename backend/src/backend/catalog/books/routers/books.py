from fastapi import APIRouter, Depends, Query, status
from fastapi_utils.cbv import cbv
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.catalog.books.managers.work import WorkManager
from src.backend.catalog.books.schemas import MAX_PAGE_SIZE, PageRequest
from src.backend.catalog.books.schemas.work import BookSearchPage, BookSort
from src.backend.catalog.books.services.external_catalog import (
    DEFAULT_LANGUAGE,
    can_search_more,
    search_open_library_more,
    search_open_library_once,
)
from src.backend.core.dependencies import get_db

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
        response_model=BookSearchPage,
        status_code=status.HTTP_200_OK,
    )
    async def get_books(
            self,
            q: str | None = Query(default=None, description="Title, author, ISBN or series"),
            language: str = Query(default=DEFAULT_LANGUAGE),
            genre: str | None = Query(default=None, description="Genre slug"),
            sort: BookSort = Query(default=BookSort.popular),
            page: int = Query(default=1, ge=1),
            size: int = Query(default=50, ge=1, le=MAX_PAGE_SIZE),
            more: bool = Query(default=False, description="Search more: bring the next Open Library results"),
    ):
        """Returns one page of catalog books.

        A search with few title/author matches in the catalog also brings in Open Library's results
        (once per query and language); `more=true` brings the next ones whatever the catalog has.
        If Open Library is down, the catalog's own results are returned. `can_search_more` says
        whether asking with `more=true` could still add books.
        """
        manager = WorkManager(self.session)
        page_request = PageRequest(page=page, size=size)
        term = q.strip() if q else ""
        searches_open_library = bool(term) and not genre
        if searches_open_library:
            search = search_open_library_more if more else search_open_library_once
            await search(self.session, term, language)
        result = await manager.get_works_page(page_request, q=q, genre=genre, sort=sort)
        return BookSearchPage(
            items=result.items,
            page=result.page,
            size=result.size,
            total_items=result.total_items,
            can_search_more=searches_open_library and await can_search_more(term, language),
        )
