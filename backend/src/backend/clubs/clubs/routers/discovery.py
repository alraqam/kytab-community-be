from fastapi import APIRouter, Depends, Query, status
from fastapi_filter import FilterDepends
from fastapi_utils.cbv import cbv

from src.backend.clubs.clubs.dependencies.club import get_club_discovery_manager, get_club_manager, get_club_or_404
from src.backend.clubs.clubs.filters.club import ClubDiscoveryFilter, ClubPublicFilter
from src.backend.clubs.clubs.managers.club import ClubManager
from src.backend.clubs.clubs.managers.discovery import ClubDiscoveryManager
from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.clubs.schemas.club import GetClubDiscovery, GetBookReadingInClubs, GetClub, GetClubPreview
from src.backend.core.responses import error_responses
from src.backend.identity.auth.dependencies.auth import get_current_user_or_none
from src.backend.identity.auth.models.auth import User

router = APIRouter(
    prefix="/clubs",
    tags=["club discovery"]
)

@cbv(router)
class ClubDiscoveryRouter:
    """CBV router for the club directory; open to guests."""

    manager: ClubDiscoveryManager = Depends(get_club_discovery_manager)
    user: User | None = Depends(get_current_user_or_none)

    @router.get(
        "/discover",
        summary="club directory with filters, sorting and pagination",
        response_model=GetClubDiscovery,
        status_code=status.HTTP_200_OK,
    )
    async def discover_clubs(
            self,
            filters: ClubDiscoveryFilter = FilterDepends(ClubDiscoveryFilter),
            page: int = Query(default=1, ge=1),
            size: int = Query(default=6, ge=1, le=50),
    ):
        """Lists clubs for the directory; `mine` needs a signed-in user and includes secret clubs."""
        return await self.manager.discover(self.user, filters, page, size)

    @router.get(
        "/books-reading-now",
        summary="books clubs are reading now",
        response_model=list[GetBookReadingInClubs],
        status_code=status.HTTP_200_OK,
    )
    async def get_books_reading_in_clubs(
            self,
            limit: int = Query(default=5, ge=1, le=20),
    ):
        """Returns the books most listed clubs are reading now ("Klublarda hozir o'qilmoqda")."""
        return await self.manager.get_books_reading_in_clubs(limit)

    @router.get(
        "/public",
        summary="getting all clubs",
        response_model=list[GetClub],
        tags=["club"],
        status_code=status.HTTP_200_OK,
    )
    async def get_clubs_list(
            self,
            filters: ClubPublicFilter = FilterDepends(ClubPublicFilter)
    ):
        """Lists non-secret, non-archived clubs, optionally filtered and sorted."""
        return await self.manager.get_clubs_list(filters)

    @router.get(
        "/{club_id}/preview",
        summary="getting club preview",
        response_model=GetClubPreview,
        tags=["club"],
        status_code=status.HTTP_200_OK,
        responses=error_responses(404),
    )
    async def get_club_preview(
            self,
            club: Club = Depends(get_club_or_404),
            club_manager: ClubManager = Depends(get_club_manager),
    ):
        """Returns a club's pre-join preview: name, description, member count, and current book(s).

        Public and Private clubs can be previewed by anyone, guests included; Secret clubs only
        by invited users, members, and platform staff.
        """
        return await club_manager.get_club_preview(self.user, club)
