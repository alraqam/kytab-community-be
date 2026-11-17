from fastapi import APIRouter, Depends, status
from fastapi_utils.cbv import cbv

from src.backend.core.responses import error_responses
from src.backend.identity.auth.dependencies.auth import get_current_user
from src.backend.identity.auth.models.auth import User
from src.backend.notifications.dependencies.notification import get_notification_schedule_manager
from src.backend.notifications.managers.schedule import NotificationScheduleManager
from src.backend.notifications.schemas.notification import GetNotificationSchedule, UpdateNotificationSchedule

router = APIRouter(
    prefix="/notifications/schedule",
    tags=["notification_preferences"]
)



@cbv(router)
class NotificationScheduleRouter:
    """CBV router for the current user's quiet hours and digest delivery time."""

    manager: NotificationScheduleManager = Depends(get_notification_schedule_manager)
    user: User = Depends(get_current_user)

    @router.get(
        "/",
        summary="getting quiet hours and digest time",
        response_model=GetNotificationSchedule,
        status_code=status.HTTP_200_OK,
        responses=error_responses(401),
    )
    async def get_schedule(self):
        """Returns the current user's quiet hours and digest delivery time."""
        return await self.manager.get_schedule(self.user)

    @router.put(
        "/",
        summary="updating quiet hours and digest time",
        response_model=GetNotificationSchedule,
        status_code=status.HTTP_200_OK,
        responses=error_responses(401),
    )
    async def update_schedule(
            self,
            request: UpdateNotificationSchedule,
    ):
        """Changes quiet hours (email and push are held back during them) and the digest day and time."""
        return await self.manager.update_schedule(self.user, request)
