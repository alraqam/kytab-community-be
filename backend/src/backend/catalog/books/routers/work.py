from fastapi import APIRouter, Depends, Query, status
from fastapi_utils.cbv import cbv

from src.backend.catalog.books.dependencies.author import get_author_manager
from src.backend.catalog.books.dependencies.edition import get_edition_manager
from src.backend.catalog.books.dependencies.genre import get_genre_manager
from src.backend.catalog.books.dependencies.series import get_series_manager
from src.backend.catalog.books.dependencies.work import get_work_manager, get_work_or_404
from src.backend.catalog.books.schemas import MAX_PAGE_SIZE, PageRequest, PageResult
from src.backend.catalog.books.managers.author import AuthorManager
from src.backend.catalog.books.managers.edition import EditionManager
from src.backend.catalog.books.managers.genre import GenreManager
from src.backend.catalog.books.managers.series import SeriesManager
from src.backend.catalog.books.managers.work import WorkManager
from src.backend.catalog.books.models.book import Work
from src.backend.catalog.books.schemas.author import GetAuthor
from src.backend.catalog.books.schemas.edition import GetEdition
from src.backend.catalog.books.schemas.genre import GetGenre
from src.backend.catalog.books.schemas.series import GetSeries
from src.backend.catalog.books.schemas.work import BookSort, GetWork
from src.backend.clubs.clubs.dependencies.club import get_club_discovery_manager
from src.backend.clubs.clubs.managers.discovery import ClubDiscoveryManager
from src.backend.clubs.clubs.schemas.club import GetClubReadingWork
from src.backend.library.shelf.schemas.shelf import GetWorkShelvedCount
from src.backend.core.responses import error_responses

router = APIRouter(
    prefix="/works",
)


@cbv(router)
class WorkRouter:
    """CBV router exposing Work read endpoints under /works."""

    manager: WorkManager = Depends(get_work_manager)
    edition_manager: EditionManager = Depends(get_edition_manager)
    author_manager: AuthorManager = Depends(get_author_manager)
    genre_manager: GenreManager = Depends(get_genre_manager)
    series_manager: SeriesManager = Depends(get_series_manager)
    discovery_manager: ClubDiscoveryManager = Depends(get_club_discovery_manager)

    @router.get(
        "/",
        summary="getting catalog works (paginated)",
        response_model=PageResult[GetWork],
        tags=["works"],
        status_code=status.HTTP_200_OK,
    )
    async def get_works(
            self,
            q: str | None = Query(default=None, description="Title, author, ISBN or series"),
            genre: str | None = Query(default=None, description="Genre slug"),
            sort: BookSort = Query(default=BookSort.popular),
            page: int = Query(default=1, ge=1),
            size: int = Query(default=50, ge=1, le=MAX_PAGE_SIZE),
    ):
        """Returns one page of catalog works with optional search, genre filter and sort."""
        return await self.manager.get_works_page(PageRequest(page=page, size=size), q=q, genre=genre, sort=sort)

    @router.get(
        "/{work_id}",
        summary="getting work by id",
        response_model=GetWork,
        tags=["works"],
        status_code=status.HTTP_200_OK,
        responses=error_responses(404),
    )
    async def get_work_by_id(
            self,
            work: Work = Depends(get_work_or_404),
    ):
        """Returns the work with the given ID."""
        return work

    @router.get(
        "/{work_id}/edition",
        summary="getting work's editions",
        response_model=list[GetEdition],
        tags=["works"],
        status_code=status.HTTP_200_OK,
        responses=error_responses(404),
    )
    async def get_editions_by_work(
            self,
            work: Work = Depends(get_work_or_404),
    ):
        """Returns all editions linked to the given work."""
        return await self.edition_manager.get_editions_by_work(work.id)

    @router.get(
        "/{work_id}/authors",
        summary="getting work's authors",
        response_model=list[GetAuthor],
        tags=["works"],
        status_code=status.HTTP_200_OK,
        responses=error_responses(404),
    )
    async def get_authors_for_work(
            self,
            work: Work = Depends(get_work_or_404),
    ):
        """Returns all author linked to the given work."""
        return await self.author_manager.get_authors_for_work(work.id)

    @router.get(
        "/{work_id}/genres",
        summary="getting work's genres",
        response_model=list[GetGenre],
        tags=["works"],
        status_code=status.HTTP_200_OK,
        responses=error_responses(404),
    )
    async def get_genres_for_work(
            self,
            work: Work = Depends(get_work_or_404),
    ):
        """Returns all genre linked to the given work."""
        return await self.genre_manager.get_genres_for_work(work.id)

    @router.get(
        "/{work_id}/series",
        summary="getting work's series",
        response_model=list[GetSeries],
        tags=["works"],
        status_code=status.HTTP_200_OK,
        responses=error_responses(404),
    )
    async def get_series_for_work(
            self,
            work: Work = Depends(get_work_or_404),
    ):
        """Returns all series linked to the given work."""
        return await self.series_manager.get_series_for_work(work.id)

    @router.get(
        "/{work_id}/clubs",
        summary="getting clubs reading a work now",
        response_model=list[GetClubReadingWork],
        tags=["works"],
        status_code=status.HTTP_200_OK,
        responses=error_responses(404),
    )
    async def get_clubs_reading_work(
            self,
            work_id: int,
    ):
        """Returns the public and private clubs reading the work now (never secret ones)."""
        return await self.discovery_manager.get_clubs_reading_work(work_id)

    @router.get(
        "/{work_id}/shelved-count",
        summary="getting number of readers who shelved a work",
        response_model=GetWorkShelvedCount,
        tags=["works"],
        status_code=status.HTTP_200_OK,
        responses=error_responses(404),
    )
    async def get_work_shelved_count(
            self,
            work_id: int,
    ):
        """Returns how many readers have the work on a shelf."""
        return await self.discovery_manager.get_work_shelved_count(work_id)
