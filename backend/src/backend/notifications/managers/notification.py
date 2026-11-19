from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.identity.auth.models.auth import User
from src.backend.notifications.dependencies.notification import is_notification_owner
from src.backend.notifications.services.email import send_notification_email
from src.backend.notifications.exceptions.notification import NotificationNotFoundError
from src.backend.notifications.filters.notification import NotificationFilter
from src.backend.notifications.managers.preference import NotificationPreferenceManager
from src.backend.notifications.models.notification import Notification, NotificationPreference
from src.backend.notifications.services.push import send_notification_push
from src.backend.notifications.messages import NotificationKind, render
from src.backend.notifications.schemas.notification import GetNotification, DigestFrequency
from src.backend.notifications.services.details import to_notification_views
from src.backend.notifications.repository.notification import NotificationRepository
from src.backend.notifications.repository.push_subscription import PushSubscriptionRepository
from src.backend.notifications.repository.schedule import NotificationScheduleRepository
from src.backend.notifications.services.schedule import is_quiet_now, to_get_schedule


class NotificationManager:
    """Handles notification business logic: creation, delivery preferences, and read/delete state."""

    def __init__(
            self,
            session: AsyncSession
    ):
        self.session = session
        self.notification_repo = NotificationRepository(session)
        self.preference_manager = NotificationPreferenceManager(session)
        self.push_subscription_repo = PushSubscriptionRepository(session)
        self.schedule_repo = NotificationScheduleRepository(session)

    async def create_notification(
            self,
            user_id: int,
            category: str,
            kind: NotificationKind,
            params: dict | None = None,
            object_type: str | None = None,
            object_id: int | None = None,
            club_id: int | None = None,
            actor_id: int | None = None,
    ) -> Notification:
        """Creates a notification row for a user, with its text rendered from the message catalog.

        Args:
            user_id: ID of the user the notification is for.
            category: Notification category.
            kind: Message kind (selects the text).
            params: Message parameters (club, user, ...).
            object_type: Optional type of the entity the notification references.
            object_id: Optional ID of the entity the notification references.
            club_id: Optional ID of the club the notification is scoped to.
            actor_id: Optional ID of the user whose action caused the notification.

        Returns:
            Newly created Notification instance.
        """
        title, body = render(kind, params)
        result = await self.notification_repo.create_notification(
            actor_id=actor_id,
            user_id=user_id,
            category=category,
            kind=NotificationKind(kind).value,
            params=params or {},
            title=title,
            body=body,
            object_type=object_type,
            object_id=object_id,
            club_id=club_id,
        )
        await self.session.commit()
        return result

    async def get_effective_preference(
            self,
            user_id: int,
            category: str,
            club_id: int | None = None,
    ) -> NotificationPreference | None:
        """Resolves the preference that governs a notification, preferring a club-scoped one over the general one.

        Args:
            user_id: ID of the user whose preference to look up.
            category: Notification category.
            club_id: Optional club ID to check for a club-scoped preference first.

        Returns:
            Matching NotificationPreference, or None if the user has no preference set for the category.
        """
        if club_id is not None:
            preference = await self.preference_manager.get_preference(user_id, category, club_id)
            if preference:
                return preference
        return await self.preference_manager.get_preference(user_id, category, None)

    async def notify(
            self,
            user: User,
            category: str,
            kind: NotificationKind,
            params: dict | None = None,
            object_type: str | None = None,
            object_id: int | None = None,
            club_id: int | None = None,
            actor_id: int | None = None,
    ) -> Notification | None:
        """Notifies a single user according to their effective preference: in-app row and/or email.

        During the user's quiet hours email and push are not sent; the in-app notification still is.

        Args:
            user: User to notify.
            category: Notification category.
            kind: Message kind (selects the text).
            params: Message parameters (club, user, ...).
            object_type: Optional type of the entity the notification references.
            object_id: Optional ID of the entity the notification references.
            club_id: Optional ID of the club the notification is scoped to.
            actor_id: Optional ID of the user whose action caused the notification.

        Returns:
            Created Notification if an in-app notification was recorded, otherwise None.
        """
        if user.is_deleted or not user.is_active:
            # Deleted (in their grace period) and suspended accounts get nothing: no in-app, email or push.
            return None
        preference = await self.get_effective_preference(user.id, category, club_id)

        notification = None
        if preference is None or (preference.in_app_enabled and not preference.is_muted):
            notification = await self.create_notification(
                user_id=user.id,
                category=category,
                kind=kind,
                params=params,
                object_type=object_type,
                object_id=object_id,
                club_id=club_id,
                actor_id=actor_id,
            )

        # In digest mode email arrives only in the daily/weekly digest, not one by one.
        wants_email = (
            preference is not None and preference.email_enabled and not preference.is_muted
            and preference.digest_frequency == DigestFrequency.none
        )
        wants_push = preference is not None and preference.push_enabled and not preference.is_muted
        title, body = render(kind, params)
        if (wants_email or wants_push) and is_quiet_now(to_get_schedule(await self.schedule_repo.get_by_user(user.id))):
            return notification

        if wants_email:
            send_notification_email.delay(user.email, title, body)

        if wants_push:
            subscriptions = await self.push_subscription_repo.get_by_user(user.id)
            for subscription in subscriptions:
                send_notification_push.delay(subscription.endpoint, subscription.p256dh, subscription.auth, title, body)

        return notification

    async def notify_many(
            self,
            users: list[User],
            category: str,
            kind: NotificationKind,
            params: dict | None = None,
            object_type: str | None = None,
            object_id: int | None = None,
            club_id: int | None = None,
            actor_id: int | None = None,
    ) -> None:
        """Notifies multiple users, applying each user's own preference.

        Args:
            users: Users to notify.
            category: Notification category.
            kind: Message kind (selects the text).
            params: Message parameters (club, user, ...).
            object_type: Optional type of the entity the notification references.
            object_id: Optional ID of the entity the notification references.
            club_id: Optional ID of the club the notification is scoped to.
            actor_id: Optional ID of the user whose action caused the notification.
        """
        for user in users:
            await self.notify(user, category, kind, params, object_type, object_id, club_id, actor_id)

    async def mark_as_read(
            self,
            user: User,
            notification: Notification,
    ) -> None:
        """Marks a single notification as read.

        Args:
            user: User performing the action; must own the notification.
            notification: Notification instance to mark as read.

        Raises:
            IsNotNotificationOwnerError: When the user does not own the notification.
        """
        await is_notification_owner(user, notification)
        await self.notification_repo.mark_as_read(notification)
        await self.session.commit()

    async def mark_all_as_read(
            self,
            user: User,
    ) -> None:
        """Marks all of a user's unread notifications as read.

        Args:
            user: User whose notifications should be marked as read.
        """
        await self.notification_repo.mark_all_as_read(user.id)
        await self.session.commit()

    async def delete_notification(
            self,
            user: User,
            notification: Notification,
    ) -> None:
        """Deletes a notification.

        Args:
            user: User performing the action; must own the notification.
            notification: Notification instance to delete.

        Raises:
            IsNotNotificationOwnerError: When the user does not own the notification.
        """
        await is_notification_owner(user, notification)
        await self.notification_repo.delete_notification(notification)
        await self.session.commit()

    async def get_user_notifications(
            self,
            user: User,
            filters: NotificationFilter | None = None,
    ) -> list[GetNotification]:
        """Lists a user's notifications, optionally filtered, with stage labels and spoiler-safe quotes.

        Args:
            user: User whose notifications to list.
            filters: NotificationFilter to apply, or None for no filtering.

        Returns:
            List of GetNotification views of the matching notifications.
        """
        result = await self.notification_repo.get_user_notifications(user.id, filters)
        return await to_notification_views(self.session, user, list(result))

    async def get_user_notification(
            self,
            user: User,
            notification: Notification,
    ) -> GetNotification:
        """Returns one of the user's notifications, with the same spoiler-safe view as the list.

        Args:
            user: User asking; must own the notification.
            notification: Notification instance.

        Returns:
            GetNotification view of the notification.

        Raises:
            IsNotNotificationOwnerError: When the user does not own the notification.
        """
        await is_notification_owner(user, notification)
        return (await to_notification_views(self.session, user, [notification]))[0]

    async def get_unread_count(
            self,
            user: User,
    ) -> int:
        """Counts a user's unread notifications.

        Args:
            user: User whose unread notifications to count.

        Returns:
            Number of unread notifications.
        """
        result = await self.notification_repo.get_unread_count(user.id)
        return result

    async def get_notification_by_id(
            self,
            notification_id: int,
    ) -> Notification:
        """Fetches a single notification by ID.

        Args:
            notification_id: ID of the notification to fetch.

        Returns:
            Matching Notification instance.

        Raises:
            NotificationNotFoundError: When no notification matches the ID.
        """
        result = await self.notification_repo.get_notification_by_id(notification_id)
        if not result:
            raise NotificationNotFoundError("Notification not found")
        return result
