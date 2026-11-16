from fastapi import APIRouter, Depends, status
from fastapi_utils.cbv import cbv

from src.backend.clubs.clubs.dependencies.club import get_club_or_404
from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.events.dependencies.event import get_club_event_or_404, get_event_reminder_manager
from src.backend.clubs.events.managers.reminder import EventReminderManager
from src.backend.clubs.events.models.event import ClubEvent
from src.backend.clubs.events.schemas.event import GetEventReminder, SetEventReminder
from src.backend.identity.auth.dependencies.auth import get_current_user
from src.backend.identity.auth.models.auth import User
from src.backend.core.responses import error_responses

router = APIRouter(
    prefix="/{event_id}/reminder",
    tags=["events"]
)


@cbv(router)
class EventReminderRouter:
    """CBV router for the current member's personal reminder before an event."""

    manager: EventReminderManager = Depends(get_event_reminder_manager)
    user: User = Depends(get_current_user)
    club: Club = Depends(get_club_or_404)
    event: ClubEvent = Depends(get_club_event_or_404)

    @router.get(
        "/",
        summary="getting my event reminder",
        response_model=GetEventReminder,
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 403, 404),
    )
    async def get_reminder(
            self,
    ):
        """Returns the current member's reminder for the event (minutes_before is null when off)."""
        return await self.manager.get_reminder(self.user, self.club, self.event)

    @router.put(
        "/",
        summary="setting my event reminder",
        response_model=GetEventReminder,
        status_code=status.HTTP_200_OK,
        responses=error_responses(401, 403, 404),
    )
    async def set_reminder(
            self,
            request: SetEventReminder,
    ):
        """Sets the reminder; minutes_before null turns it off."""
        return await self.manager.set_reminder(self.user, self.club, self.event, request)
