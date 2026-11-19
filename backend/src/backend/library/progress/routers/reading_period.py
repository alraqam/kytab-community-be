from fastapi import APIRouter, Depends, status
from fastapi_utils.cbv import cbv

from src.backend.identity.users.dependencies.user import get_user_or_404
from src.backend.identity.auth.dependencies.auth import get_current_user
from src.backend.identity.auth.models.auth import User
from src.backend.library.progress.dependencies.progress import get_reading_period_manager, get_reading_period_or_404
from src.backend.library.progress.managers.reading_period import ReadingPeriodManager
from src.backend.library.progress.models.progress import ReadingPeriod
from src.backend.library.progress.schemas.progress import GetReadingPeriod
from src.backend.library.shelf.dependencies.shelf import get_shelf_item_or_404, get_shelf_or_404
from src.backend.library.shelf.models.shelf import ShelfItem, Shelf
from src.backend.core.responses import error_responses

router = APIRouter(
    prefix="/{shelf_item_id}/period",
)

@cbv(router)
class ReadingPeriodRouter:
    """CBV router for starting, finishing, and retrieving reading periods for a shelf item."""

    shelf: Shelf = Depends(get_shelf_or_404)
    shelf_item: ShelfItem = Depends(get_shelf_item_or_404)
    period_manager: ReadingPeriodManager = Depends(get_reading_period_manager)
    user: User = Depends(get_current_user)

    @router.post(
        "/",
        summary="start reading period",
        response_model=GetReadingPeriod,
        tags=["reading_period"],
        status_code=status.HTTP_201_CREATED,
        responses=error_responses(401, 403, 404, 409),
    )
    async def start_reading_period(
            self,
    ):
        """Starts a new reading period for the shelf item."""
        result = await self.period_manager.start_reading_period(self.user, self.shelf_item)
        return result

    @router.put(
        "/{reading_period_id}",
        summary="set finished reading period",
        tags=["reading_period"],
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 403, 404),
    )
    async def set_finishing_date(
            self,
            reading_period: ReadingPeriod = Depends(get_reading_period_or_404)
    ):
        """Marks a reading period as finished."""
        await self.period_manager.set_finishing_date(self.user, reading_period)

    @router.delete(
        "/{reading_period_id}",
        summary="deleting reading period",
        tags=["reading_period"],
        status_code=status.HTTP_204_NO_CONTENT,
        responses=error_responses(401, 403, 404),
    )
    async def delete_reading_period(
            self,
            reading_period: ReadingPeriod = Depends(get_reading_period_or_404)
    ):
        """Deletes a reading period."""
        await self.period_manager.delete_reading_period(self.user, reading_period)

    @router.get(
        "/",
        summary="getting shelf item's reading periods",
        response_model=list[GetReadingPeriod],
        tags=["reading_period"],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 404),
    )
    async def get_shelf_item_periods(
            self,
    ):
        """Fetches all reading periods for the shelf item."""
        result = await self.period_manager.get_shelf_item_periods(self.shelf_item, self.user, self.shelf)
        return result

    @router.get(
        "/{reading_period_id}",
        summary="getting reading period by id",
        response_model=GetReadingPeriod,
        tags=["reading_period"],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 404),
    )
    async def get_reading_period_by_id(
            self,
            reading_period: ReadingPeriod = Depends(get_reading_period_or_404)
    ):
        """Fetches a reading period by ID."""
        return await self.period_manager.get_visible_reading_period(self.user, self.shelf, reading_period)

    @router.get(
        "/user/{user_id}",
        summary="getting user's reading periods",
        response_model=list[GetReadingPeriod],
        tags=["reading_period"],
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 403, 404),
    )
    async def get_user_reading_periods(
            self,
            user: User = Depends(get_user_or_404),
    ):
        """Fetches a user's reading periods, subject to shelf visibility rules."""
        result = await self.period_manager.get_user_reading_periods(user, self.user, self.shelf)
        return result