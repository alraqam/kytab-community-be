from datetime import datetime
from enum import Enum

from pydantic import BaseModel, Field, field_validator

from src.backend.core.time import ensure_known_timezone


class NotificationCategory(str, Enum):
    """Categories of events that can trigger a notification."""

    club_invite = "club_invite"
    join_approval = "join_approval"
    mention = "mention"
    event_reminder = "event_reminder"
    poll_opening = "poll_opening"
    poll_closing = "poll_closing"
    milestone_date_reached = "milestone_date_reached"
    discussion_prompt = "discussion_prompt"
    reply = "reply"
    milestone_opened = "milestone_opened"
    join_request = "join_request"
    general = "general"

class NotificationObjectType(str, Enum):
    """Types of entities a notification can reference via object_type/object_id."""

    club = "club"
    invitation = "invitation"
    join_request = "join_request"
    post = "post"
    comment = "comment"
    poll = "poll"
    event = "event"
    milestone = "milestone"
    discussion_prompt = "discussion_prompt"
    complaint = "complaint"
    work = "work"

class DigestFrequency(str, Enum):
    """How often a digest of notifications should be sent for a preference."""

    none = "none"
    daily = "daily"
    weekly = "weekly"

class GetNotification(BaseModel):
    """Response payload representing a notification."""

    id: int
    user_id: int
    username: str | None = None
    club_id: int | None = None
    club_name: str | None = None
    category: NotificationCategory
    # Message kind and parameters: the frontend builds the text from these (see notifications/messages.py).
    kind: str | None = None
    params: dict | None = None
    # The message rendered in the default language; shown when kind is missing (older notifications).
    title: str
    body: str | None = None
    object_type: NotificationObjectType | None = None
    object_id: int | None = None
    is_read: bool
    created_at: datetime
    actor_id: int | None = None
    actor_username: str | None = None
    actor_fullname: str | None = None
    # Stage of the referenced post or milestone, e.g. "3-bosqich".
    milestone_label: str | None = None
    # The referenced post is past the viewer's reading progress; quote is then None.
    locked: bool = False
    # Start of the referenced post's text, when the viewer may read it.
    quote: str | None = None
    # Start time of the referenced event.
    starts_at: datetime | None = None

class CreateNotificationPreference(BaseModel):
    """Request payload for creating a notification preference for a category, optionally scoped to a club."""

    club_id: int | None = None
    category: NotificationCategory
    in_app_enabled: bool = True
    email_enabled: bool = True
    push_enabled: bool = False
    digest_frequency: DigestFrequency = DigestFrequency.none

class UpdateNotificationPreference(BaseModel):
    """Request payload for updating a notification preference's delivery channels and digest frequency."""

    in_app_enabled: bool | None = None
    email_enabled: bool | None = None
    push_enabled: bool | None = None
    digest_frequency: DigestFrequency | None = None

class GetNotificationPreference(BaseModel):
    """Response payload representing a notification preference."""

    id: int
    user_id: int
    username: str | None = None
    club_id: int | None = None
    club_name: str | None = None
    category: NotificationCategory
    in_app_enabled: bool
    email_enabled: bool
    push_enabled: bool
    digest_frequency: DigestFrequency
    is_muted: bool
    created_at: datetime
    updated_at: datetime | None = None

class CreatePushSubscription(BaseModel):
    """Request payload for registering a browser's Web Push subscription."""

    endpoint: str
    p256dh: str
    auth: str

class DeletePushSubscription(BaseModel):
    """Request payload for removing a browser's Web Push subscription."""

    endpoint: str

class GetPushSubscription(BaseModel):
    """Response payload representing a registered push subscription."""

    id: int
    user_id: int
    endpoint: str
    created_at: datetime

TIME_PATTERN = r"^([01][0-9]|2[0-3]):[0-5][0-9]$"

class GetNotificationSchedule(BaseModel):
    """A user's quiet hours and digest delivery time."""

    timezone: str
    quiet_hours_enabled: bool
    # "HH:MM" in the user's time zone; the window may cross midnight (22:00-08:00).
    quiet_start: str
    quiet_end: str
    # 0 = Monday ... 6 = Sunday; used by weekly digests.
    digest_day: int
    digest_time: str

class UpdateNotificationSchedule(BaseModel):
    """Request payload for changing quiet hours and digest delivery time; unset fields keep their value."""

    timezone: str | None = Field(default=None, max_length=64)
    quiet_hours_enabled: bool | None = None
    quiet_start: str | None = Field(default=None, pattern=TIME_PATTERN)
    quiet_end: str | None = Field(default=None, pattern=TIME_PATTERN)
    digest_day: int | None = Field(default=None, ge=0, le=6)
    digest_time: str | None = Field(default=None, pattern=TIME_PATTERN)

    @field_validator("timezone")
    @classmethod
    def validate_timezone(cls, value: str | None) -> str | None:
        """Checks that the time zone is a known IANA name, e.g. "Asia/Tashkent".

        Args:
            value: Time zone name.

        Returns:
            The time zone name.

        Raises:
            ValueError: When the time zone is unknown.
        """
        return ensure_known_timezone(value)
