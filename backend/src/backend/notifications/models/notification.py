from sqlalchemy import Column, BigInteger, ForeignKey, String, Boolean, Text, DateTime, UniqueConstraint, Integer, select, \
    Index, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import column_property

from src.backend.clubs.clubs.models.club import Club
from src.backend.core.models import Base, IntIdMixin, TimeActionMixin
from src.backend.identity.auth.models.auth import User
from src.backend.identity.profile.models.profile import Profile


class Notification(Base, IntIdMixin, TimeActionMixin):
    """ORM model representing a single in-app notification delivered to a user."""

    __tablename__ = "notifications"

    user_id = Column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    club_id = Column(BigInteger, ForeignKey("clubs.id", ondelete="CASCADE"), nullable=True)
    category = Column(String(100), nullable=False)
    # What happened and its details; the frontend renders the text from these in the reader's language.
    kind = Column(String(50), nullable=True)
    params = Column(JSONB, nullable=True)
    # The same message rendered in the default language (email, push, digest, and old rows without a kind).
    title = Column(String(255), nullable=False)
    body = Column(Text, nullable=True)
    object_type = Column(String(100), nullable=True)
    object_id = Column(BigInteger, nullable=True)
    is_read = Column(Boolean, nullable=False, default=False)
    # The user whose action caused the notification, if any.
    actor_id = Column(BigInteger, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


class NotificationPreference(Base, IntIdMixin, TimeActionMixin):
    """ORM model representing a user's notification delivery settings for a category, optionally scoped to a club."""

    __tablename__ = "notification_preferences"

    user_id = Column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    club_id = Column(BigInteger, ForeignKey("clubs.id", ondelete="CASCADE"), nullable=True)
    category = Column(String(100), nullable=False)
    in_app_enabled = Column(Boolean, nullable=False, default=True)
    email_enabled = Column(Boolean, nullable=False, default=True)
    push_enabled = Column(Boolean, nullable=False, default=False)
    digest_frequency = Column(String(100), nullable=False, default="none")
    is_muted = Column(Boolean, nullable=False, default=False)
    last_digest_sent_at = Column(DateTime, nullable=True)

    __table_args__ = (
        UniqueConstraint("user_id", "club_id", "category", name="uq_user_club_category_preference"),
        # NULLs never collide in the constraint above, so general preferences need their own index.
        Index("uq_user_category_general_preference", "user_id", "category", unique=True,
              postgresql_where=text("club_id IS NULL")),
    )


class NotificationSchedule(Base, IntIdMixin, TimeActionMixin):
    """ORM model for a user's quiet hours and digest delivery time, in the user's own time zone."""

    __tablename__ = "notification_schedules"

    user_id = Column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True)
    timezone = Column(String(64), nullable=False, default="Asia/Tashkent")
    quiet_hours_enabled = Column(Boolean, nullable=False, default=False)
    quiet_start = Column(String(5), nullable=False, default="22:00")
    quiet_end = Column(String(5), nullable=False, default="08:00")
    # 0 = Monday ... 6 = Sunday; used by weekly digests.
    digest_day = Column(Integer, nullable=False, default=0)
    digest_time = Column(String(5), nullable=False, default="08:00")


class PushSubscription(Base, IntIdMixin, TimeActionMixin):
    """ORM model representing a browser's Web Push subscription for a user."""

    __tablename__ = "push_subscriptions"

    user_id = Column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    endpoint = Column(Text, nullable=False, unique=True)
    p256dh = Column(String(255), nullable=False)
    auth = Column(String(255), nullable=False)


Notification.username = column_property(
    select(User.username).where(User.id == Notification.user_id).correlate_except(User).scalar_subquery()
)
Notification.club_name = column_property(
    select(Club.name).where(Club.id == Notification.club_id).correlate_except(Club).scalar_subquery()
)

NotificationPreference.username = column_property(
    select(User.username).where(User.id == NotificationPreference.user_id).correlate_except(User).scalar_subquery()
)
NotificationPreference.club_name = column_property(
    select(Club.name).where(Club.id == NotificationPreference.club_id).correlate_except(Club).scalar_subquery()
)
Notification.actor_username = column_property(
    select(User.username).where(User.id == Notification.actor_id).correlate_except(User).scalar_subquery()
)
Notification.actor_fullname = column_property(
    select(Profile.fullname).where(Profile.user_id == Notification.actor_id).correlate_except(Profile).scalar_subquery()
)
