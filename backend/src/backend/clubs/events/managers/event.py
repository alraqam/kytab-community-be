from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.clubs.club_membership.managers.membership import ClubMembershipManager
from src.backend.clubs.club_membership.permissions.membership import is_owner_or_moderator, can_view_club
from src.backend.clubs.clubs.models.club import Club
from src.backend.clubs.events.exceptions.event import EventDateInPastError, EventNotFoundError
from src.backend.clubs.events.models.event import ClubEvent
from src.backend.clubs.events.repository.event import ClubEventRepository
from src.backend.clubs.events.repository.reminder import EventReminderRepository
from src.backend.clubs.events.schemas.event import CreateClubEvent, UpdateClubEvent
from src.backend.identity.auth.models.auth import User
from src.backend.identity.users.managers.user import UserManager
from src.backend.notifications.managers.notification import NotificationManager
from src.backend.notifications.schemas.notification import NotificationCategory, NotificationObjectType
from src.backend.notifications.messages import NotificationKind


class ClubEventManager:
    """Handles business logic for club events: creation, updates, deletion, and retrieval."""

    def __init__(
            self,
            session: AsyncSession
    ):
        """
        Args:
            session: Async SQLAlchemy session.
        """
        self.session = session
        self.event_repo = ClubEventRepository(session)
        self.reminder_repo = EventReminderRepository(session)
        self.membership_manager = ClubMembershipManager(session)
        self.user_manager = UserManager(session)
        self.notification_manager = NotificationManager(session)

    async def _notify_other_members(
            self,
            user: User,
            club: Club,
            category: str,
            kind: NotificationKind,
            params: dict,
            object_type: str,
            object_id: int,
    ) -> None:
        """Notifies every club member except the given user about an event change.

        Args:
            user: User to exclude from notification (the actor).
            club: Club whose members will be notified.
            category: Notification category.
            title: Notification title text.
            object_type: Type of the object the notification refers to.
            object_id: ID of the object the notification refers to.
        """
        memberships = await self.membership_manager.get_memberships(club, user)
        recipients = [
            await self.user_manager.get_user_by_id(membership.user_id)
            for membership in memberships
            if membership.user_id != user.id
        ]
        await self.notification_manager.notify_many(
            recipients,
            category=category,
            kind=kind,
            params=params,
            object_type=object_type,
            object_id=object_id,
            club_id=club.id,
            actor_id=user.id,
        )

    async def create_event(
            self,
            user: User,
            club: Club,
            request: CreateClubEvent
    ) -> ClubEvent:
        """Creates a new club event and notifies the other club members.

        Args:
            user: User creating the event; must be the club owner or a moderator.
            club: Club the event belongs to.
            request: CreateClubEvent payload with event details.

        Returns:
            Newly created ClubEvent instance.

        Raises:
            IsNotClubOwnerError: When the user is not an owner or moderator.
            EventDateInPastError: When the start or end time is in the past, or start is not before end.
        """
        is_owner_or_moderator(club, user.id)

        if request.start_at <= datetime.now(timezone.utc) or request.end_at <= datetime.now(timezone.utc):
            raise EventDateInPastError("Event start and end time can not be in past")

        if request.start_at >= request.end_at:
            raise EventDateInPastError("Event start can not be before end time")

        response = await self.event_repo.create_event(
            club_id=club.id,
            created_by_id=user.id,
            title=request.title,
            description=request.description,
            start_at=request.start_at,
            end_at=request.end_at,
            timezone=request.timezone,
            location_text=request.location_text,
            meeting_url=request.meeting_url,
        )

        await self.session.commit()

        await self._notify_other_members(
            user, club,
            category=NotificationCategory.general,
            kind=NotificationKind.event_created,
            params={"club": club.name, "event": response.title},
            object_type=NotificationObjectType.event,
            object_id=response.id,
        )
        return await self.event_repo.get_event_by_id(response.id)

    async def update_event(
            self,
            user: User,
            club: Club,
            event: ClubEvent,
            request: UpdateClubEvent
    ) -> None:
        """Updates a club event's fields and notifies the other club members.

        Args:
            user: User updating the event; must be the club owner or a moderator.
            club: Club the event belongs to.
            event: ClubEvent instance to update.
            request: UpdateClubEvent payload with the fields to change.

        Raises:
            IsNotClubOwnerError: When the user is not an owner or moderator.
            EventDateInPastError: When the new start or end time is in the past.
        """
        is_owner_or_moderator(club, user.id)

        if request.start_at:
            if request.start_at <= datetime.now(timezone.utc):
                raise EventDateInPastError("Event start time can not be in past")

        if request.end_at:
            if request.end_at <= datetime.now(timezone.utc):
                raise EventDateInPastError("Event end time can not be in past")

        # Check the event's final times, combining what is sent with what is stored.
        start_at = request.start_at or event.start_at
        end_at = request.end_at or event.end_at
        if start_at >= end_at:
            raise EventDateInPastError("Event start can not be after its end")

        response = await self.event_repo.update_event(
            event=event,
            title=request.title,
            description=request.description,
            start_at=request.start_at,
            end_at=request.end_at,
            timezone=request.timezone,
            location_text=request.location_text,
            meeting_url=request.meeting_url,
        )
        if request.start_at:
            await self.reminder_repo.reset_event_reminders(event.id)

        await self.session.commit()

        await self._notify_other_members(
            user, club,
            category=NotificationCategory.general,
            kind=NotificationKind.event_updated,
            params={"club": club.name, "event": event.title},
            object_type=NotificationObjectType.event,
            object_id=event.id,
        )

    async def delete_event(
            self,
            user: User,
            club: Club,
            event: ClubEvent,
    ) -> None:
        """Deletes a club event.

        Args:
            user: User deleting the event; must be the club owner or a moderator.
            club: Club the event belongs to.
            event: ClubEvent instance to delete.

        Raises:
            IsNotClubOwnerError: When the user is not an owner or moderator.
        """
        is_owner_or_moderator(club, user.id)

        await self.event_repo.delete_event(
            event=event,
        )
        await self.session.commit()

    async def get_club_events(
            self,
            user: User,
            club: Club
    ) -> list[ClubEvent]:
        """Lists all events for a club.

        Args:
            user: User requesting the events; must be a club member or platform staff.
            club: Club whose events are being listed.

        Returns:
            List of matching ClubEvent instances.

        Raises:
            NotClubMemberError: When a non-staff user is not a member of a public club.
            ClubAccessDeniedError: When a non-staff user is not a member of a private or
                secret club (indistinguishable from the club not existing).
        """
        await can_view_club(club, user, self.session, viewed="events")
        events = await self.event_repo.get_club_events(
            club_id=club.id,
        )
        return events

    async def get_club_future_events(
            self,
            user: User,
            club: Club
    ) -> list[ClubEvent]:
        """Lists a club's events that have not yet started.

        Args:
            user: User requesting the events; must be a club member or platform staff.
            club: Club whose future events are being listed.

        Returns:
            List of matching ClubEvent instances.

        Raises:
            NotClubMemberError: When a non-staff user is not a member of a public club.
            ClubAccessDeniedError: When a non-staff user is not a member of a private or
                secret club (indistinguishable from the club not existing).
        """
        await can_view_club(club, user, self.session, viewed="upcoming events")
        events = await self.event_repo.get_club_future_events(
            club_id=club.id,
        )
        return events

    async def get_events_for_club_reminder(
            self,
            now: datetime,
            days_ahead: int,
    ) -> list[ClubEvent]:
        """Lists not-yet-announced events of active clubs starting `days_ahead` days from today (event's time zone).

        Args:
            now: Current moment (timezone-aware).
            days_ahead: How many days ahead the event starts.

        Returns:
            List of matching ClubEvent instances.
        """
        return await self.event_repo.get_events_for_club_reminder(now, days_ahead)

    async def mark_club_reminder_sent(
            self,
            event: ClubEvent,
            now: datetime,
    ) -> None:
        """Records that the event's club reminder went out.

        Args:
            event: ClubEvent instance.
            now: Moment of sending.
        """
        await self.event_repo.mark_club_reminder_sent(event, now)

    async def get_event_by_id(
            self,
            event_id: int,
    ) -> ClubEvent:
        """Fetches a single event by ID.

        Args:
            event_id: ID of the event to fetch.

        Returns:
            Matching ClubEvent instance.

        Raises:
            EventNotFoundError: When no event with the given ID exists.
        """
        event = await self.event_repo.get_event_by_id(
            event_id=event_id,
        )
        if not event:
            raise EventNotFoundError("Event not found")
        return event